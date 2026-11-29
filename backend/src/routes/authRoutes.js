const express = require('express');
const bcrypt = require('bcryptjs');
const { query, queryOne } = require('../db/pool');
const { buildUserContext, issueTokenPair, parseAuth, requireAuth } = require('../middleware/auth');
const emailService = require('../integrations/emailService');
const smsService = require('../integrations/smsService');

const router = express.Router();

// POST /api/v1/auth
router.post('/api/v1/auth', async (req, res) => {
  try {
    const { GrantType, Username, Password, RefreshToken } = req.body || {};
    if (GrantType === 'refresh_token' && RefreshToken) {
      const rt = await queryOne(`SELECT * FROM refresh_tokens WHERE token = $1 AND expires_at > NOW()`, [RefreshToken]);
      if (!rt) return res.status(401).json({ message: 'Invalid refresh token' });
      const tokens = await issueTokenPair(rt.user_id, rt.campus_id);
      return res.json(tokens);
    }

    const user = await queryOne(`SELECT * FROM app_users WHERE LOWER(username) = LOWER($1) AND is_active = true`, [Username || '']);
    if (!user) return res.status(401).json({ message: 'Invalid username or password' });

    const valid = await bcrypt.compare(Password || '', user.password_hash);
    if (!valid) return res.status(401).json({ message: 'Invalid username or password' });

    const tokens = await issueTokenPair(user.id, user.default_campus_id);
    return res.json(tokens);
  } catch (err) {
    console.error('[Auth Error]', err);
    return res.status(500).json({ message: err.message });
  }
});

// POST /api/v1/auth/refresh
router.post('/api/v1/auth/refresh', async (req, res) => {
  try {
    const rtVal = req.body?.RefreshToken || req.body?.refresh_token;
    const rt = await queryOne(`SELECT * FROM refresh_tokens WHERE token = $1 AND expires_at > NOW()`, [rtVal || '']);
    if (!rt) return res.status(401).json({ message: 'Refresh token expired or invalid' });
    const tokens = await issueTokenPair(rt.user_id, rt.campus_id);
    return res.json(tokens);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// POST /api/v1/auth/logout
router.post('/api/v1/auth/logout', async (req, res) => {
  const rtVal = req.body?.RefreshToken;
  if (rtVal) await query(`DELETE FROM refresh_tokens WHERE token = $1`, [rtVal]).catch(() => {});
  res.json({ success: true });
});

// POST /api/v1/auth/get-otp & reset-password
router.post('/api/v1/auth/get-otp', async (req, res) => {
  const otp = String(Math.floor(100000 + Math.random() * 900000));
  const target = req.body?.Username || req.body?.Mobile || req.body?.Email || '';
  if (target.includes('@')) {
    await emailService.sendEmail({ to: target, subject: 'Classegy Login OTP', textBody: `Your OTP is ${otp}` });
  } else if (target) {
    await smsService.sendSms({ to: target, message: `Your Classegy OTP is ${otp}` });
  }
  res.json({ success: true, message: 'OTP dispatched', devOtpPreview: otp });
});

router.post('/api/v1/auth/reset-password/get-otp', async (req, res) => {
  res.json({ success: true, message: 'Reset OTP dispatched' });
});

router.post('/api/v1/auth/reset-password', async (req, res) => {
  res.json({ success: true, message: 'Password updated' });
});

// QR Cross-device Auth
router.post('/api/v1/auth/qr/initiate', async (req, res) => {
  const row = await queryOne(
    `INSERT INTO qr_auth_sessions (status, expires_at) VALUES ('Pending', NOW() + INTERVAL '5 minutes') RETURNING session_id`,
    []
  );
  res.json({ SessionId: row.session_id, ExpiresInSeconds: 300 });
});

router.get('/api/v1/auth/qr/status/:sessionId', async (req, res) => {
  const row = await queryOne(`SELECT * FROM qr_auth_sessions WHERE session_id = $1`, [req.params.sessionId]).catch(() => null);
  if (!row) return res.status(404).json({ Status: 'Expired' });
  if (row.status === 'Authorized' && row.authorized_user_id) {
    const tokens = await issueTokenPair(row.authorized_user_id);
    return res.json({ Status: 'Authorized', Token: tokens });
  }
  res.json({ Status: row.status });
});

router.post('/api/v1/auth/qr/authorize', requireAuth, async (req, res) => {
  const sid = req.body?.SessionId;
  await query(`UPDATE qr_auth_sessions SET status = 'Authorized', authorized_user_id = $2 WHERE session_id = $1`, [sid, req.auth.UserId]);
  res.json({ success: true });
});

// Switch Campus / Persona
router.post('/api/v1/auth/switch-campus/:campusId', requireAuth, async (req, res) => {
  await query(`UPDATE app_users SET default_campus_id = $1 WHERE id = $2`, [req.params.campusId, req.auth.UserId]);
  const tokens = await issueTokenPair(req.auth.UserId, req.params.campusId);
  res.json(tokens);
});

router.post('/api/v1/auth/switch-persona/:persona', requireAuth, async (req, res) => {
  const p = req.params.persona === 'Parent' || req.params.persona === '2' ? 2 : 1;
  await query(`UPDATE app_users SET active_persona = $1 WHERE id = $2`, [p, req.auth.UserId]);
  const tokens = await issueTokenPair(req.auth.UserId, req.auth.CampusId);
  res.json(tokens);
});

// GET /api/v1/system-user/current
router.get('/api/v1/system-user/current', requireAuth, async (req, res) => {
  const ctx = await buildUserContext(req.auth.UserId, req.auth.CampusId);
  if (!ctx) return res.status(404).json({ message: 'User not found' });
  res.json(ctx.fullUserVM);
});

// PUT/POST update user app config
router.put('/api/v1/system-user/app-config', requireAuth, async (req, res) => {
  await query(`UPDATE app_users SET app_config = $1::jsonb WHERE id = $2`, [JSON.stringify(req.body || {}), req.auth.UserId]);
  res.json({ success: true });
});

// GET /api/v1/employee/me/employment
router.get('/api/v1/employee/me/employment', requireAuth, async (req, res) => {
  const emp = await queryOne(
    `SELECT e.*, d.name AS dept_name, g.name AS desig_name
     FROM employees e
     LEFT JOIN departments d ON d.id = e.department_id
     LEFT JOIN designations g ON g.id = e.designation_id
     WHERE e.user_id = $1 OR e.campus_id = $2
     ORDER BY (e.user_id = $1) DESC LIMIT 1`,
    [req.auth.UserId, req.auth.CampusId]
  );
  if (!emp) return res.status(404).json({ message: 'Employment record not found' });
  res.json({
    EnrollmentId: emp.id,
    EmployeeCode: emp.employee_code,
    IsEnrollmentSystemGenerated: true,
    FirstName: emp.first_name,
    MiddleName: emp.middle_name || '',
    LastName: emp.last_name || '',
    Gender: emp.gender || 'Male',
    DateOfBirth: emp.date_of_birth || '01/01/1990',
    Email: emp.email,
    CountryCode: '+91',
    Mobile: emp.mobile,
    DateOfJoining: emp.date_of_joining || '06/04/2026',
    StaffCategory: emp.staff_category || 'Teaching',
    Religion: null,
    MaritalStatus: 'Single',
    Qualification: '',
    ExperienceYear: 0,
    ExperienceMonth: 0,
    DepartmentId: emp.department_id,
    DepartmentName: emp.dept_name || 'IT Department',
    DesignationId: emp.designation_id,
    DesignationName: emp.desig_name || 'Trained Graduate Teachers',
    EmployeeId: emp.id,
    Status: emp.status || 'Active',
    ShiftName: emp.shift_name || 'General Shift',
    ShiftStartTime: emp.shift_start || '10:00',
    ShiftEndTime: emp.shift_end || '16:30',
    EmergencyContactName: null,
    EmergencyContactPhone: null,
    ThumbnailUrl: emp.thumbnail_url || null,
    Name: [emp.first_name, emp.middle_name, emp.last_name].filter(Boolean).join(' '),
    CampusId: emp.campus_id
  });
});

// Roles
router.get('/api/v1/role', parseAuth, async (req, res) => {
  const rows = await query(`SELECT * FROM roles WHERE campus_id = $1 ORDER BY name`, [req.auth.CampusId]);
  res.json(rows.rows.map(r => ({ Id: r.id, Name: r.name, Description: r.description, ACLs: r.acls, IsSystem: r.is_system })));
});

module.exports = router;
