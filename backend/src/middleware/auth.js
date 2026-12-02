const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const { queryOne, query } = require('../db/pool');

function formatIssuedAt(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  const h = d.getHours();
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hr12 = h % 12 || 12;
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())}/${d.getFullYear()} ${hr12}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${ampm}`;
}

async function buildUserContext(userId, overrideCampusId = null) {
  const user = await queryOne(
    `SELECT u.*, o.code AS org_code, o.name AS org_name
     FROM app_users u
     JOIN organizations o ON o.id = u.organization_id
     WHERE u.id = $1 AND u.is_active = true`,
    [userId]
  );
  if (!user) return null;

  const campusId = overrideCampusId || user.default_campus_id;
  const campus = await queryOne(`SELECT * FROM campuses WHERE id = $1`, [campusId])
    || await queryOne(`SELECT * FROM campuses WHERE organization_id = $1 ORDER BY is_default DESC LIMIT 1`, [user.organization_id]);
  const ay = await queryOne(`SELECT * FROM academic_years WHERE campus_id = $1 AND is_current = true LIMIT 1`, [campus.id])
    || await queryOne(`SELECT * FROM academic_years WHERE is_current = true LIMIT 1`);
  const emp = await queryOne(`SELECT id FROM employees WHERE user_id = $1 LIMIT 1`, [userId]);
  const stu = await queryOne(`SELECT id FROM students WHERE user_id = $1 LIMIT 1`, [userId]);

  const rolesRes = await query(
    `SELECT r.id, r.name, r.acls FROM roles r
     JOIN user_roles ur ON ur.role_id = r.id
     WHERE ur.user_id = $1`,
    [userId]
  );
  const aclSet = new Set();
  const roleIds = [];
  const roleNames = [];
  for (const r of rolesRes.rows) {
    roleIds.push(r.id);
    roleNames.push(r.name);
    if (Array.isArray(r.acls)) r.acls.forEach((a) => aclSet.add(a));
  }

  const allCampuses = user.is_super_admin || user.has_multi_campus_access
    ? await query(`SELECT id, code, name, logo, is_default FROM campuses WHERE organization_id = $1 ORDER BY is_default DESC, name ASC`, [user.organization_id])
    : await query(`SELECT id, code, name, logo, is_default FROM campuses WHERE id = $1`, [campus.id]);

  const activePersonaInt = user.user_type === 'Parent' ? 2 : user.user_type === 'Student' || user.user_type === 'ExternalStudent' ? 4 : (user.active_persona || 1);
  const activePersonaStr = activePersonaInt === 2 ? 'Parent' : activePersonaInt === 4 ? 'Student' : 'Staff';
  const effectiveUserType = activePersonaInt === 2 ? 'Parent' : activePersonaInt === 4 ? (user.user_type || 'Student') : (user.user_type || 'Staff');

  const userDataJwt = {
    OrganizationCode: user.org_code || 'DPS',
    CampusCode: campus?.code || 'DPSLC01',
    UserId: user.id,
    UserName: user.username,
    Name: user.full_name,
    LanguageId: '00000000-0000-0000-0000-000000000001',
    Roles: roleIds,
    UserInfoId: user.id,
    OrganizationId: user.organization_id,
    AcademicYearId: ay?.id || '00000000-0000-0000-0000-000000000001',
    AcademicYear: ay?.name || '2026-2027',
    UserType: (effectiveUserType === 'ExternalStudent' || effectiveUserType === 'Student') ? 4 : effectiveUserType === 'Parent' ? 2 : 1,
    CampusType: campus?.campus_type ?? 0,
    IsSuperAdmin: Boolean(user.is_super_admin),
    TimeZone: campus?.timezone || 'Asia/Kolkata',
    AppConfig: null,
    ACLs: [...aclSet],
    DateFormat: campus?.date_format || 'dd/MM/yyyy',
    CountryCode: campus?.country_code || '+91',
    DateTimeFormatName: campus?.date_time_format || 'DD/MM/YYYY HH:mm',
    Currency: campus?.currency || 'INR',
    ThumbnailUrl: user.thumbnail_url || null,
    Gender: 0,
    AccessibleCampuses: [],
    HasMultiCampusAccess: Boolean(user.has_multi_campus_access),
    HasDualPersona: Boolean(user.has_dual_persona),
    ActivePersona: activePersonaInt,
    EmployeeEnrollmentId: emp?.id || '00000000-0000-0000-0000-000000000001',
    StudentEnrollmentId: stu?.id || null,
    ParentId: effectiveUserType === 'Parent' ? user.id : '00000000-0000-0000-0000-000000000001',
    EnabledModules: [],
    CampusId: campus.id
  };

  const rawCfg = user.app_config || {};
  const normalizedTheme = rawCfg.Theme === 'classegy' ? 'teckausigy' : (rawCfg.Theme || 'teckausigy');
  const fullUserVM = {
    ...userDataJwt,
    Roles: roleIds,
    UserType: effectiveUserType,
    CampusType: 'School',
    AppConfig: {
      Theme: normalizedTheme,
      Mode: rawCfg.Mode || 'Light',
      DateTimeFormatName: rawCfg.DateTimeFormatName || null,
      NavLayout: rawCfg.NavLayout || 'sidebar',
      SidebarState: rawCfg.SidebarState || 'expanded'
    },
    ACLs: [...aclSet],
    Gender: user.gender || 'Male',
    ActivePersona: activePersonaStr,
    AccessibleCampuses: allCampuses.rows.map((c) => ({
      CampusId: c.id,
      CampusName: c.name,
      CampusCode: c.code,
      Logo: c.logo,
      IsDefault: c.is_default,
      RoleId: roleIds[0] || '00000000-0000-0000-0000-000000000001',
      RoleName: roleNames[0] || 'User'
    }))
  };

  return { user, campus, ay, userDataJwt, fullUserVM };
}

async function issueTokenPair(userId, campusId = null) {
  const ctx = await buildUserContext(userId, campusId);
  if (!ctx) return null;

  const jti = crypto.randomUUID();
  const payload = {
    jti,
    ClientId: 'ngapp',
    UserName: ctx.user.username,
    UserData: JSON.stringify(ctx.userDataJwt),
    IssuedAt: formatIssuedAt()
  };

  const accessToken = jwt.sign(payload, config.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: config.jwtExpiresIn,
    issuer: 'teckausigy',
    audience: 'teckausigy-app'
  });

  const refreshToken = crypto.randomBytes(24).toString('hex');
  await query(
    `INSERT INTO refresh_tokens (token, user_id, campus_id, expires_at)
     VALUES ($1, $2, $3, NOW() + ($4 || ' days')::interval)`,
    [refreshToken, userId, ctx.campus.id, String(config.refreshTokenDays)]
  );

  return {
    access_token: accessToken,
    expires_in: config.jwtExpiresIn,
    refresh_token: refreshToken,
    token_type: 'bearer',
    AccessToken: accessToken,
    RefreshToken: refreshToken
  };
}

function extractBearerToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  return '';
}

async function verifyJwtToken(token) {
  if (!token) return null;
  const decoded = jwt.verify(token, config.jwtSecret);
  if (decoded.jti) {
    const rev = await queryOne(`SELECT 1 FROM revoked_tokens WHERE jti = $1`, [decoded.jti]);
    if (rev) throw new Error('Token revoked');
  }
  const ud = typeof decoded.UserData === 'string' ? JSON.parse(decoded.UserData) : decoded.UserData;
  if (!ud?.UserId) throw new Error('Invalid token payload');
  const user = await queryOne(
    `SELECT id, is_active, is_super_admin, has_multi_campus_access, default_campus_id, active_persona, user_type
     FROM app_users WHERE id = $1`,
    [ud.UserId]
  );
  if (!user || !user.is_active) throw new Error('Account inactive or deleted');
  return { decoded, ud, user };
}

async function requireAuth(req, res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ message: 'Unauthorized: Bearer token required' });
    }
    const verified = await verifyJwtToken(token);
    const { decoded, ud, user } = verified;

    // Only honor X-Campus-Id header when user has multi-campus/super-admin access or assigned role on that campus
    const reqCampus = req.headers['x-campus-id'];
    if (reqCampus && /^[0-9a-f-]{36}$/i.test(String(reqCampus)) && String(reqCampus) !== ud.CampusId) {
      if (user.is_super_admin || user.has_multi_campus_access) {
        ud.CampusId = String(reqCampus);
      } else {
        const hasRole = await queryOne(
          `SELECT 1 FROM user_roles WHERE user_id = $1 AND campus_id = $2 LIMIT 1`,
          [user.id, String(reqCampus)]
        );
        if (hasRole) ud.CampusId = String(reqCampus);
      }
    }

    ud.IsSuperAdmin = Boolean(user.is_super_admin);
    ud.UserTypeStr = user.user_type || 'Staff';
    if (user.user_type === 'Student' || user.user_type === 'ExternalStudent') ud.UserType = 4;
    else if (user.user_type === 'Parent') ud.UserType = 2;
    ud._jti = decoded.jti || null;
    ud._exp = decoded.exp || null;
    req.auth = ud;
    return next();
  } catch (err) {
    return res.status(401).json({ message: err.message || 'Invalid or expired token' });
  }
}

function requireSuperAdminOrAcl(...acls) {
  const required = acls.flat().filter(Boolean);
  return (req, res, next) => {
    if (!req.auth) return res.status(401).json({ message: 'Unauthorized' });
    if (req.auth.IsSuperAdmin) return next();
    if (required.length > 0 && Array.isArray(req.auth.ACLs) && required.some((a) => req.auth.ACLs.includes(a))) return next();
    return res.status(403).json({ message: `Forbidden: requires ${required.join(' or ') || 'SuperAdmin'} permission` });
  };
}

function requireStaff(req, res, next) {
  if (!req.auth) return res.status(401).json({ message: 'Unauthorized' });
  if (req.auth.IsSuperAdmin) return next();
  if (Number(req.auth.UserType) === 1 && !['Student', 'ExternalStudent', 'Parent'].includes(req.auth.UserTypeStr)) return next();
  return res.status(403).json({ message: 'Forbidden: Staff or Administrator access required' });
}

function requireSelfOrStaff(paramKey = 'studentId') {
  return (req, res, next) => {
    if (!req.auth) return res.status(401).json({ message: 'Unauthorized' });
    if (req.auth.IsSuperAdmin || Number(req.auth.UserType) === 1) return next();
    const target = String(req.params[paramKey] || '');
    if (target && req.auth.StudentEnrollmentId && String(req.auth.StudentEnrollmentId) === target) {
      return next();
    }
    return res.status(403).json({ message: 'Forbidden: You may only access your own student records' });
  };
}

module.exports = {
  buildUserContext,
  issueTokenPair,
  extractBearerToken,
  verifyJwtToken,
  requireAuth,
  requireSuperAdminOrAcl,
  requireStaff,
  requireSelfOrStaff
};
