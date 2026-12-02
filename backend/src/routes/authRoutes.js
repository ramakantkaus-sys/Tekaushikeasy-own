const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const { query, queryOne } = require('../db/pool');
const {
  buildUserContext,
  issueTokenPair,
  extractBearerToken,
  verifyJwtToken,
  requireAuth,
  requireSuperAdminOrAcl
} = require('../middleware/auth');
const emailService = require('../integrations/emailService');
const smsService = require('../integrations/smsService');
const chategyHub = require('../realtime/chategyHub');
const { authLimiter } = require('../middleware/rateLimit');

const router = express.Router();

function hashOtp(otp) {
  return crypto.createHash('sha256').update(String(otp).trim()).digest('hex');
}

function safeEqualHex(a, b) {
  try {
    const ba = Buffer.from(String(a), 'hex');
    const bb = Buffer.from(String(b), 'hex');
    return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
  } catch {
    return false;
  }
}

async function logAuthEvent({ campusId = null, userId = null, username = '', userType = 'Staff', loginType = 'Password', req, status = 'Success', failureReason = null }) {
  try {
    const ip = (req?.headers?.['x-forwarded-for'] || req?.socket?.remoteAddress || '127.0.0.1').toString().slice(0, 64);
    const platform = req?.body?.DevicePlatform || 'Web';
    await query(
      `INSERT INTO auth_logs (campus_id, user_id, username, user_type, login_type, device_platform, ip_address, status, failure_reason)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [campusId, userId, username || null, userType || 'Staff', loginType, platform, ip, status, failureReason]
    );
  } catch {}
}

async function recordUserDevice(userId, userType, req) {
  try {
    const ua = String(req?.headers?.['user-agent'] || 'Web Browser');
    const os = /Windows/i.test(ua) ? 'Windows' : /Mac/i.test(ua) ? 'macOS' : /Android/i.test(ua) ? 'Android' : /Linux/i.test(ua) ? 'Linux' : 'Browser';
    const deviceName = req?.body?.DeviceIdentifier || (/Chrome/i.test(ua) ? 'Chrome Browser' : /Firefox/i.test(ua) ? 'Firefox Browser' : 'Web Browser');
    const platform = req?.body?.DevicePlatform || 'Web';
    const existing = await queryOne(`SELECT id FROM user_devices WHERE user_id = $1 AND device_name = $2 LIMIT 1`, [userId, deviceName]);
    if (existing) {
      await query(`UPDATE user_devices SET last_active = NOW(), is_current = true WHERE id = $1`, [existing.id]);
    } else {
      await query(
        `INSERT INTO user_devices (user_id, user_type, device_name, os, platform, is_trusted, is_active, is_current)
         VALUES ($1, $2, $3, $4, $5, true, true, true)`,
        [userId, userType || 'Staff', deviceName, os, platform]
      );
    }
  } catch {}
}

async function findUserByIdentifier(identifier) {
  const clean = String(identifier || '').trim();
  if (!clean) return null;
  return queryOne(
    `SELECT * FROM app_users WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($1) OR mobile = $1 LIMIT 1`,
    [clean]
  );
}

// POST /api/v1/auth (Password, OTP, RefreshToken)
router.post('/api/v1/auth', authLimiter, async (req, res) => {
  try {
    const { GrantType = 'password', Username, Password, RefreshToken, Guid } = req.body || {};
    const grant = String(GrantType || 'password').toLowerCase();

    if (grant === 'refresh_token' && RefreshToken) {
      const rt = await queryOne(`SELECT * FROM refresh_tokens WHERE token = $1 AND expires_at > NOW()`, [RefreshToken]);
      if (!rt) {
        await logAuthEvent({ username: Username, loginType: 'RefreshToken', req, status: 'Failed', failureReason: 'Invalid or expired refresh token' });
        return res.status(401).json({ message: 'Invalid refresh token' });
      }
      await query(`DELETE FROM refresh_tokens WHERE token = $1`, [RefreshToken]);
      const tokens = await issueTokenPair(rt.user_id, rt.campus_id);
      if (!tokens) return res.status(401).json({ message: 'Account inactive' });
      await logAuthEvent({ campusId: rt.campus_id, userId: rt.user_id, loginType: 'RefreshToken', req, status: 'Success' });
      return res.json(tokens);
    }

    const user = await findUserByIdentifier(Username);
    if (!user) {
      await logAuthEvent({ username: Username, loginType: grant === 'otp' ? 'OTP' : 'Password', req, status: 'Failed', failureReason: 'User not found' });
      return res.status(401).json({ message: 'Invalid username or password' });
    }
    if (!user.is_active) {
      await logAuthEvent({ campusId: user.default_campus_id, userId: user.id, username: user.username, userType: user.user_type, loginType: grant === 'otp' ? 'OTP' : 'Password', req, status: 'Failed', failureReason: 'Account deactivated' });
      return res.status(403).json({ message: 'User account is deactivated' });
    }

    if (grant === 'otp') {
      const otpCode = String(Password || '').trim();
      const otpRow = Guid
        ? await queryOne(`SELECT * FROM otp_requests WHERE guid = $1 AND used = false AND expires_at > NOW()`, [Guid]).catch(() => null)
        : await queryOne(
            `SELECT * FROM otp_requests WHERE user_id = $1 AND purpose = 'login' AND used = false AND expires_at > NOW() ORDER BY created_at DESC LIMIT 1`,
            [user.id]
          );
      if (!otpRow || otpRow.attempts >= 5 || !safeEqualHex(otpRow.otp_hash, hashOtp(otpCode))) {
        if (otpRow) await query(`UPDATE otp_requests SET attempts = attempts + 1 WHERE guid = $1`, [otpRow.guid]);
        await logAuthEvent({ campusId: user.default_campus_id, userId: user.id, username: user.username, userType: user.user_type, loginType: 'OTP', req, status: 'Failed', failureReason: 'Invalid or expired OTP' });
        return res.status(401).json({ message: 'Invalid or expired OTP' });
      }
      await query(`UPDATE otp_requests SET used = true WHERE guid = $1`, [otpRow.guid]);
      const tokens = await issueTokenPair(user.id, user.default_campus_id);
      await recordUserDevice(user.id, user.user_type, req);
      await logAuthEvent({ campusId: user.default_campus_id, userId: user.id, username: user.username, userType: user.user_type, loginType: 'OTP', req, status: 'Success' });
      return res.json(tokens);
    }

    const valid = await bcrypt.compare(Password || '', user.password_hash);
    if (!valid) {
      await logAuthEvent({ campusId: user.default_campus_id, userId: user.id, username: user.username, userType: user.user_type, loginType: 'Password', req, status: 'Failed', failureReason: 'Incorrect password' });
      return res.status(401).json({ message: 'Invalid username or password' });
    }

    const tokens = await issueTokenPair(user.id, user.default_campus_id);
    await recordUserDevice(user.id, user.user_type, req);
    await logAuthEvent({ campusId: user.default_campus_id, userId: user.id, username: user.username, userType: user.user_type, loginType: 'Password', req, status: 'Success' });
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
    await query(`DELETE FROM refresh_tokens WHERE token = $1`, [rtVal]);
    const tokens = await issueTokenPair(rt.user_id, rt.campus_id);
    if (!tokens) return res.status(401).json({ message: 'Account inactive or not found' });
    await logAuthEvent({ campusId: rt.campus_id, userId: rt.user_id, loginType: 'RefreshToken', req, status: 'Success' });
    return res.json(tokens);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// POST /api/v1/auth/logout
router.post('/api/v1/auth/logout', async (req, res) => {
  try {
    const rtVal = req.body?.RefreshToken;
    if (rtVal) await query(`DELETE FROM refresh_tokens WHERE token = $1`, [rtVal]).catch(() => {});

    const bearer = extractBearerToken(req);
    if (bearer) {
      try {
        const verified = await verifyJwtToken(bearer);
        if (verified?.decoded?.jti) {
          const expTs = verified.decoded.exp ? new Date(verified.decoded.exp * 1000) : new Date(Date.now() + 86400000);
          await query(
            `INSERT INTO revoked_tokens (jti, user_id, expires_at) VALUES ($1, $2, $3) ON CONFLICT (jti) DO NOTHING`,
            [verified.decoded.jti, verified.ud.UserId, expTs]
          );
          await logAuthEvent({ campusId: verified.ud.CampusId, userId: verified.ud.UserId, username: verified.ud.UserName, loginType: 'Logout', req, status: 'Success' });
        }
      } catch {}
    }
    res.json({ success: true });
  } catch {
    res.json({ success: true });
  }
});

// POST /api/v1/auth/get-otp (Login OTP)
router.post('/api/v1/auth/get-otp', authLimiter, async (req, res) => {
  try {
    const identifier = req.body?.Username || req.body?.Mobile || req.body?.Email || '';
    const user = await findUserByIdentifier(identifier);
    if (!user || !user.is_active) {
      return res.status(404).json({ message: 'Account not found or inactive' });
    }
    const otp = String(crypto.randomInt(100000, 999999));
    const channel = user.email && String(identifier).includes('@') ? 'Email' : (user.mobile ? 'SMS' : 'Email');
    const target = channel === 'Email' ? (user.email || identifier) : (user.mobile || identifier);
    const row = await queryOne(
      `INSERT INTO otp_requests (user_id, target, channel, purpose, otp_hash, expires_at)
       VALUES ($1, $2, $3, 'login', $4, NOW() + INTERVAL '10 minutes') RETURNING guid`,
      [user.id, target, channel, hashOtp(otp)]
    );

    if (user.email) {
      await emailService.sendEmail({
        to: user.email,
        subject: 'Teckausigy Login OTP',
        textBody: `Your Teckausigy verification OTP is ${otp}. Valid for 10 minutes.`,
        campusId: user.default_campus_id
      }).catch(() => {});
    }
    if (user.mobile) {
      await smsService.sendSms({
        to: user.mobile,
        message: `Your Teckausigy login OTP is ${otp}. Valid for 10 minutes.`,
        campusId: user.default_campus_id
      }).catch(() => {});
    }
    res.json({ Body: row.guid, success: true, message: 'OTP dispatched' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/v1/auth/reset-password/get-otp
router.post('/api/v1/auth/reset-password/get-otp', authLimiter, async (req, res) => {
  try {
    const identifier = req.body?.UserName || req.body?.Username || req.body?.Email || '';
    const user = await findUserByIdentifier(identifier);
    if (!user || !user.is_active) {
      return res.status(404).json({ message: 'User account not found or inactive' });
    }
    const otp = String(crypto.randomInt(100000, 999999));
    const target = user.email || user.mobile || user.username;
    const row = await queryOne(
      `INSERT INTO otp_requests (user_id, target, channel, purpose, otp_hash, expires_at)
       VALUES ($1, $2, 'Email', 'reset_password', $3, NOW() + INTERVAL '10 minutes') RETURNING guid`,
      [user.id, target, hashOtp(otp)]
    );
    if (user.email) {
      await emailService.sendEmail({
        to: user.email,
        subject: 'Teckausigy Password Reset OTP',
        textBody: `Your Teckausigy password reset OTP is ${otp}. Valid for 10 minutes.`,
        campusId: user.default_campus_id
      }).catch(() => {});
    }
    if (user.mobile) {
      await smsService.sendSms({
        to: user.mobile,
        message: `Your Teckausigy password reset OTP is ${otp}. Valid for 10 minutes.`,
        campusId: user.default_campus_id
      }).catch(() => {});
    }
    res.json({ Body: row.guid, success: true, message: 'Reset OTP dispatched' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/v1/auth/reset-password
router.post('/api/v1/auth/reset-password', async (req, res) => {
  try {
    const { UserName, Username, GUID, Guid, OTP, Otp, NewPassword, ConfirmPassword } = req.body || {};
    const guid = GUID || Guid;
    const otpCode = String(OTP || Otp || '').trim();
    const user = await findUserByIdentifier(UserName || Username);
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (!NewPassword || String(NewPassword).length < 6) {
      return res.status(400).json({ message: 'New password must be at least 6 characters' });
    }
    if (ConfirmPassword !== undefined && NewPassword !== ConfirmPassword) {
      return res.status(400).json({ message: 'Passwords do not match' });
    }
    const otpRow = guid
      ? await queryOne(`SELECT * FROM otp_requests WHERE guid = $1 AND user_id = $2 AND used = false AND expires_at > NOW()`, [guid, user.id]).catch(() => null)
      : await queryOne(
          `SELECT * FROM otp_requests WHERE user_id = $1 AND purpose = 'reset_password' AND used = false AND expires_at > NOW() ORDER BY created_at DESC LIMIT 1`,
          [user.id]
        );
    if (!otpRow || otpRow.attempts >= 5 || !safeEqualHex(otpRow.otp_hash, hashOtp(otpCode))) {
      if (otpRow) await query(`UPDATE otp_requests SET attempts = attempts + 1 WHERE guid = $1`, [otpRow.guid]);
      await logAuthEvent({ campusId: user.default_campus_id, userId: user.id, username: user.username, loginType: 'PasswordReset', req, status: 'Failed', failureReason: 'Invalid or expired reset OTP' });
      return res.status(400).json({ message: 'Invalid or expired OTP' });
    }

    const newHash = await bcrypt.hash(String(NewPassword), 10);
    await query(`UPDATE app_users SET password_hash = $1 WHERE id = $2`, [newHash, user.id]);
    await query(`UPDATE otp_requests SET used = true WHERE guid = $1`, [otpRow.guid]);
    await query(`DELETE FROM refresh_tokens WHERE user_id = $1`, [user.id]);
    await logAuthEvent({ campusId: user.default_campus_id, userId: user.id, username: user.username, loginType: 'PasswordReset', req, status: 'Success' });
    if (user.email) {
      await emailService.sendEmail({
        to: user.email,
        subject: 'Teckausigy Password Changed',
        textBody: 'Your Teckausigy account password was successfully updated.',
        campusId: user.default_campus_id
      }).catch(() => {});
    }
    res.json({ success: true, message: 'Password updated' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/v1/auth/aspirant/send-otp & /api/v1/auth/signup
router.post('/api/v1/auth/aspirant/send-otp', async (req, res) => {
  try {
    const email = String(req.body?.Email || '').trim();
    if (!email) return res.status(400).json({ message: 'Email required' });
    const otp = String(crypto.randomInt(100000, 999999));
    const row = await queryOne(
      `INSERT INTO otp_requests (target, channel, purpose, otp_hash, expires_at)
       VALUES ($1, 'Email', 'signup', $2, NOW() + INTERVAL '10 minutes') RETURNING guid`,
      [email, hashOtp(otp)]
    );
    await emailService.sendEmail({
      to: email,
      subject: 'Teckausigy Applicant Verification OTP',
      textBody: `Welcome ${req.body?.FullName || ''}! Your verification OTP is ${otp}.`
    }).catch(() => {});
    res.json({ Body: row.guid, success: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/api/v1/auth/signup', async (req, res) => {
  try {
    const b = req.body || {};
    const email = String(b.Email || '').trim().toLowerCase();
    const username = String(b.UserName || email || '').trim().toLowerCase();
    const fullName = String(b.FullName || b.Name || username).trim();
    const password = String(b.Password || '');
    if (!username || password.length < 6) {
      return res.status(400).json({ message: 'Valid username/email and password (min 6 chars) required' });
    }
    const exists = await findUserByIdentifier(username);
    if (exists) return res.status(409).json({ message: 'Account with this username or email already exists' });

    const campus = await queryOne(`SELECT * FROM campuses ORDER BY is_default DESC LIMIT 1`);
    const hash = await bcrypt.hash(password, 10);
    const created = await queryOne(
      `INSERT INTO app_users (organization_id, default_campus_id, username, password_hash, full_name, email, mobile, user_type, is_super_admin, has_multi_campus_access, has_dual_persona)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'ExternalStudent', false, false, false) RETURNING *`,
      [campus.organization_id, campus.id, username, hash, fullName, email || null, b.Mobile || null]
    );
    await logAuthEvent({ campusId: campus.id, userId: created.id, username: created.username, userType: 'ExternalStudent', loginType: 'Signup', req, status: 'Success' });
    res.json({ UserName: created.username, FullName: created.full_name, Branch: campus.code });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// QR Cross-device Auth
router.post('/api/v1/auth/qr/initiate', async (req, res) => {
  const branchCode = req.query?.branchCode || req.body?.BranchCode || 'DPSLC01';
  const row = await queryOne(
    `INSERT INTO qr_auth_sessions (status, branch_code, expires_at) VALUES ('Pending', $1, NOW() + INTERVAL '2 minutes') RETURNING session_id`,
    [String(branchCode)]
  );
  const qrPayload = JSON.stringify({ type: 'teckausigy-qr-auth', sessionId: row.session_id, branchCode });
  res.json({ SessionId: row.session_id, ExpirySeconds: 120, QrPayload: qrPayload });
});

router.post('/api/v1/auth/qr/scan/:sessionId', requireAuth, async (req, res) => {
  const sid = req.params.sessionId;
  await query(`UPDATE qr_auth_sessions SET status = 'Scanned' WHERE session_id = $1 AND expires_at > NOW()`, [sid]).catch(() => {});
  chategyHub.emitQrEvent(sid, 'QrScanned', { SessionId: sid });
  res.json({ success: true, Status: 'Scanned' });
});

router.get('/api/v1/auth/qr/status/:sessionId', async (req, res) => {
  const row = await queryOne(`SELECT * FROM qr_auth_sessions WHERE session_id = $1`, [req.params.sessionId]).catch(() => null);
  if (!row || new Date(row.expires_at) < new Date()) {
    return res.json({ Status: 'Expired', TokenResponse: null });
  }
  if (row.status === 'Authorized' && row.authorized_user_id) {
    const tokens = await issueTokenPair(row.authorized_user_id);
    await query(`UPDATE qr_auth_sessions SET status = 'Consumed' WHERE session_id = $1`, [row.session_id]);
    return res.json({ Status: 'Authorized', TokenResponse: tokens });
  }
  res.json({ Status: row.status, TokenResponse: null });
});

router.post('/api/v1/auth/qr/authorize', requireAuth, async (req, res) => {
  const sid = req.body?.SessionId;
  const row = await queryOne(
    `UPDATE qr_auth_sessions SET status = 'Authorized', authorized_user_id = $2, device_info = $3
     WHERE session_id = $1 AND expires_at > NOW() RETURNING *`,
    [sid, req.auth.UserId, req.body?.DeviceInfo || 'Mobile Device']
  );
  if (!row) return res.status(404).json({ message: 'QR session expired or not found' });
  const tokens = await issueTokenPair(req.auth.UserId, req.auth.CampusId);
  await logAuthEvent({ campusId: req.auth.CampusId, userId: req.auth.UserId, username: req.auth.UserName, loginType: 'QRCode', req, status: 'Success' });
  chategyHub.emitQrEvent(sid, 'QrLoginSuccess', tokens);
  res.json({ success: true });
});

// Switch Campus / Persona
router.post('/api/v1/auth/switch-campus/:campusId', requireAuth, async (req, res) => {
  const targetCampus = req.params.campusId;
  if (!req.auth.IsSuperAdmin && !req.auth.HasMultiCampusAccess) {
    const hasRole = await queryOne(`SELECT 1 FROM user_roles WHERE user_id = $1 AND campus_id = $2`, [req.auth.UserId, targetCampus]);
    if (!hasRole) return res.status(403).json({ message: 'Forbidden: no access to requested campus' });
  }
  await query(`UPDATE app_users SET default_campus_id = $1 WHERE id = $2`, [targetCampus, req.auth.UserId]);
  const tokens = await issueTokenPair(req.auth.UserId, targetCampus);
  res.json(tokens);
});

router.post('/api/v1/auth/switch-persona/:persona', requireAuth, async (req, res) => {
  if (!req.auth.IsSuperAdmin && !req.auth.HasDualPersona && req.auth.UserType !== 'Parent') {
    return res.status(403).json({ message: 'Dual persona is not enabled for this account' });
  }
  const p = req.params.persona === 'Parent' || req.params.persona === '2' ? 2 : 1;
  await query(`UPDATE app_users SET active_persona = $1 WHERE id = $2`, [p, req.auth.UserId]);
  const tokens = await issueTokenPair(req.auth.UserId, req.auth.CampusId);
  res.json(tokens);
});

// System User Endpoints
router.get('/api/v1/system-user/current', requireAuth, async (req, res) => {
  const ctx = await buildUserContext(req.auth.UserId, req.auth.CampusId);
  if (!ctx) return res.status(404).json({ message: 'User not found' });
  res.json(ctx.fullUserVM);
});

router.put('/api/v1/system-user/app-config', requireAuth, async (req, res) => {
  await query(`UPDATE app_users SET app_config = $1::jsonb WHERE id = $2`, [JSON.stringify(req.body || {}), req.auth.UserId]);
  res.json({ success: true });
});

router.get('/api/v1/system-user/acls', requireAuth, (req, res) => {
  res.json(req.auth.ACLs || []);
});

router.get('/api/v1/system-user/:idUser/roles', requireAuth, async (req, res) => {
  const rows = await query(
    `SELECT r.id, r.name, r.description, ur.campus_id FROM roles r JOIN user_roles ur ON ur.role_id = r.id WHERE ur.user_id = $1`,
    [req.params.idUser]
  );
  res.json(rows.rows.map(r => ({ Id: r.id, Name: r.name, Description: r.description, CampusId: r.campus_id })));
});

router.post('/api/v1/system-user/search/employee', requireAuth, async (req, res) => {
  const rows = await query(
    `SELECT u.id, u.username, u.full_name, u.email, u.mobile, u.user_type, u.is_active, u.is_super_admin
     FROM app_users u WHERE u.user_type = 'Staff' AND (u.default_campus_id = $1 OR u.has_multi_campus_access = true) ORDER BY u.full_name`,
    [req.auth.CampusId]
  );
  const items = rows.rows.map(u => ({ Id: u.id, UserName: u.username, FullName: u.full_name, Email: u.email, Mobile: u.mobile, UserType: u.user_type, IsActive: u.is_active, IsSuperAdmin: u.is_super_admin }));
  res.json({ Items: items, TotalRecords: items.length, PageNumber: 1, TotalPages: 1 });
});

router.post('/api/v1/system-user/search/parents', requireAuth, async (req, res) => {
  const rows = await query(
    `SELECT u.id, u.username, u.full_name, u.email, u.mobile, u.is_active FROM app_users u WHERE u.user_type = 'Parent' ORDER BY u.full_name`,
    []
  );
  const items = rows.rows.map(u => ({ Id: u.id, AppUserId: u.id, UserName: u.username, FullName: u.full_name, Email: u.email, Mobile: u.mobile, IsActive: u.is_active }));
  res.json({ Items: items, TotalRecords: items.length, PageNumber: 1, TotalPages: 1 });
});

router.get('/api/v1/system-user/activate/:idUser', requireAuth, requireSuperAdminOrAcl('manage_users'), async (req, res) => {
  await query(`UPDATE app_users SET is_active = true WHERE id = $1`, [req.params.idUser]);
  res.json({ success: true });
});

router.get('/api/v1/system-user/deactivate/:idUser', requireAuth, requireSuperAdminOrAcl('manage_users'), async (req, res) => {
  await query(`UPDATE app_users SET is_active = false WHERE id = $1`, [req.params.idUser]);
  await query(`DELETE FROM refresh_tokens WHERE user_id = $1`, [req.params.idUser]);
  res.json({ success: true });
});

router.post('/api/v1/system-user/update-parent-user-status', requireAuth, requireSuperAdminOrAcl('manage_users'), async (req, res) => {
  const { AppUserId, IsActive } = req.body || {};
  await query(`UPDATE app_users SET is_active = $2 WHERE id = $1`, [AppUserId, Boolean(IsActive)]);
  res.json({ success: true });
});

router.post(['/api/v1/system-user/setup-parent-account', '/api/v1/system-user/setup-parent-account-quick'], requireAuth, async (req, res) => {
  const b = req.body || {};
  const username = String(b.UserName || b.Mobile || b.Email || `parent_${Date.now()}`).trim().toLowerCase();
  const pwd = b.Password || 'parent123';
  const hash = await bcrypt.hash(pwd, 10);
  const existing = await findUserByIdentifier(username);
  if (existing) return res.json({ Id: existing.id, UserName: existing.username, FullName: existing.full_name });
  const row = await queryOne(
    `INSERT INTO app_users (organization_id, default_campus_id, username, password_hash, full_name, email, mobile, user_type, has_dual_persona, active_persona)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'Parent', false, 2) RETURNING *`,
    [req.auth.OrganizationId, req.auth.CampusId, username, hash, b.FullName || b.ParentName || 'Parent User', b.Email || null, b.Mobile || null]
  );
  res.json({ Id: row.id, UserName: row.username, FullName: row.full_name });
});

router.get('/api/v1/system-user/update-academic-year/:idAcademicYear', requireAuth, async (req, res) => {
  res.json({ success: true, AcademicYearId: req.params.idAcademicYear });
});

router.get('/api/v1/system-user/cross-campus', requireAuth, async (req, res) => {
  const rows = await query(`SELECT id, username, full_name, email, is_super_admin, has_multi_campus_access FROM app_users WHERE has_multi_campus_access = true`);
  res.json(rows.rows.map(u => ({ AppUserId: u.id, UserName: u.username, FullName: u.full_name, Email: u.email, IsSuperAdmin: u.is_super_admin })));
});

router.get('/api/v1/system-user/search-org-users', requireAuth, async (req, res) => {
  const q = `%${String(req.query.q || '').trim()}%`;
  const rows = await query(`SELECT id, username, full_name, email, user_type FROM app_users WHERE organization_id = $1 AND (username ILIKE $2 OR full_name ILIKE $2) LIMIT 50`, [req.auth.OrganizationId, q]);
  res.json(rows.rows.map(u => ({ Id: u.id, UserName: u.username, FullName: u.full_name, Email: u.email, UserType: u.user_type })));
});

router.post('/api/v1/system-user/:appUserId/toggle-multi-campus-allowed', requireAuth, requireSuperAdminOrAcl('manage_campuses'), async (req, res) => {
  await query(`UPDATE app_users SET has_multi_campus_access = NOT has_multi_campus_access WHERE id = $1`, [req.params.appUserId]);
  res.json({ success: true });
});

// Employee employment profile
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
router.get('/api/v1/role', requireAuth, async (req, res) => {
  const rows = await query(`SELECT * FROM roles WHERE campus_id = $1 ORDER BY name`, [req.auth.CampusId]);
  res.json(rows.rows.map(r => ({ Id: r.id, Name: r.name, Description: r.description, ACLs: r.acls, IsSystem: r.is_system })));
});

// Auth Logs
router.post('/api/v1/auth-log/search', requireAuth, async (req, res) => {
  const page = Math.max(1, Number(req.body?.PageNumber || 1));
  const size = Math.min(100, Math.max(1, Number(req.body?.PageSize || 25)));
  const kw = String(req.body?.SearchText || '').trim();
  const params = [];
  let where = '1=1';
  if (kw) {
    params.push(`%${kw}%`);
    where += ` AND (username ILIKE $1 OR login_type ILIKE $1 OR status ILIKE $1)`;
  }
  const rows = await query(`SELECT * FROM auth_logs WHERE ${where} ORDER BY created_at DESC LIMIT ${size} OFFSET ${(page - 1) * size}`, params);
  const cnt = await queryOne(`SELECT COUNT(*)::int AS c FROM auth_logs WHERE ${where}`, params);
  res.json({
    Items: rows.rows.map(a => ({
      Id: a.id, UserId: a.user_id, UserName: a.username, UserType: a.user_type,
      LoginType: a.login_type, DevicePlatform: a.device_platform, IpAddress: a.ip_address,
      Status: a.status, FailureReason: a.failure_reason, CreatedAt: a.created_at
    })),
    TotalRecords: cnt?.c || 0, PageNumber: page, TotalPages: Math.max(1, Math.ceil((cnt?.c || 0) / size))
  });
});

router.get('/api/v1/auth-log/summary', requireAuth, async (req, res) => {
  const s = await queryOne(`
    SELECT
      COUNT(*) FILTER (WHERE status='Success' AND created_at::date = CURRENT_DATE)::int AS today,
      COUNT(DISTINCT user_id) FILTER (WHERE status='Success' AND created_at::date = CURRENT_DATE)::int AS uniq_today,
      COUNT(*) FILTER (WHERE status='Success' AND created_at >= NOW() - INTERVAL '7 days')::int AS week,
      COUNT(*) FILTER (WHERE status='Success' AND login_type='Password')::int AS pwd,
      COUNT(*) FILTER (WHERE status='Success' AND login_type='OTP')::int AS otp,
      COUNT(*) FILTER (WHERE status='Success' AND login_type='QRCode')::int AS qr,
      COUNT(*) FILTER (WHERE status='Success' AND login_type='RefreshToken')::int AS rt,
      COUNT(*) FILTER (WHERE status='Success' AND device_platform='Mobile')::int AS mob,
      COUNT(*) FILTER (WHERE status='Success' AND device_platform!='Mobile')::int AS web
    FROM auth_logs
  `);
  res.json({
    TotalLoginsToday: s?.today || 0,
    UniqueUsersToday: s?.uniq_today || 0,
    TotalLoginsThisWeek: s?.week || 0,
    PasswordLogins: s?.pwd || 0,
    OtpLogins: s?.otp || 0,
    QrCodeLogins: s?.qr || 0,
    RefreshTokenLogins: s?.rt || 0,
    MobileLogins: s?.mob || 0,
    WebLogins: s?.web || 0
  });
});

router.get('/api/v1/auth-log/user/:userId/history', requireAuth, async (req, res) => {
  const rows = await query(`SELECT * FROM auth_logs WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`, [req.params.userId]);
  res.json(rows.rows.map(a => ({ Id: a.id, LoginType: a.login_type, DevicePlatform: a.device_platform, IpAddress: a.ip_address, Status: a.status, CreatedAt: a.created_at })));
});

// User Devices
router.get('/api/v1/system-user-device/my-devices', requireAuth, async (req, res) => {
  const rows = await query(`SELECT * FROM user_devices WHERE user_id = $1 ORDER BY last_active DESC`, [req.auth.UserId]);
  res.json(rows.rows.map(d => ({
    Id: d.id, DeviceName: d.device_name, OS: d.os, Platform: d.platform,
    LastActive: d.last_active, LastLoginAt: d.last_active, IsCurrentDevice: d.is_current,
    IsTrusted: d.is_trusted, AppVersion: '26.6.5-teckausigy', Location: d.location, IsActive: d.is_active
  })));
});

router.post('/api/v1/system-user-device/register-device', requireAuth, async (req, res) => {
  const b = req.body || {};
  const row = await queryOne(
    `INSERT INTO user_devices (user_id, user_type, device_name, os, platform, location) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [req.auth.UserId, req.auth.UserType || 'Staff', b.DeviceName || 'Device', b.OS || 'Web', b.Platform || 'Web', b.Location || 'Self-Hosted']
  );
  res.json({ Id: row.id, DeviceName: row.device_name, IsActive: row.is_active });
});

router.put('/api/v1/system-user-device/:deviceId/trusted', requireAuth, async (req, res) => {
  await query(`UPDATE user_devices SET is_trusted = NOT is_trusted WHERE id = $1 AND user_id = $2`, [req.params.deviceId, req.auth.UserId]);
  res.json({ success: true });
});

router.put('/api/v1/system-user-device/:deviceId/block', requireAuth, async (req, res) => {
  await query(`UPDATE user_devices SET is_active = false WHERE id = $1 AND user_id = $2`, [req.params.deviceId, req.auth.UserId]);
  res.json({ success: true });
});

router.delete('/api/v1/system-user-device/:deviceId', requireAuth, async (req, res) => {
  await query(`DELETE FROM user_devices WHERE id = $1 AND user_id = $2`, [req.params.deviceId, req.auth.UserId]);
  res.json({ success: true });
});

// Platform Auth compatibility
router.post('/api/v1/platform/auth/login', authLimiter, async (req, res) => {
  const user = await findUserByIdentifier(req.body?.EmailOrUsername);
  if (!user || !user.is_active || !(await bcrypt.compare(req.body?.Password || '', user.password_hash))) {
    return res.status(401).json({ message: 'Invalid credentials' });
  }
  const tokens = await issueTokenPair(user.id, user.default_campus_id);
  res.json({
    Token: tokens.access_token,
    FullName: user.full_name,
    Email: user.email,
    Role: user.is_super_admin ? 'Super Admin' : user.user_type,
    ExpiresAt: new Date(Date.now() + tokens.expires_in * 1000).toISOString()
  });
});

router.get('/api/v1/platform/auth/me', requireAuth, (req, res) => {
  res.json({
    FullName: req.auth.Name,
    Email: `${req.auth.UserName}@teckausigy.local`,
    Role: req.auth.IsSuperAdmin ? 'Super Admin' : 'User',
    ExpiresAt: req.auth._exp ? new Date(req.auth._exp * 1000).toISOString() : null
  });
});

router.post('/api/v1/platform/auth/logout', requireAuth, async (req, res) => {
  if (req.auth._jti) {
    await query(
      `INSERT INTO revoked_tokens (jti, user_id, expires_at) VALUES ($1, $2, NOW() + INTERVAL '1 day') ON CONFLICT (jti) DO NOTHING`,
      [req.auth._jti, req.auth.UserId]
    );
  }
  res.json({ success: true });
});

module.exports = router;
