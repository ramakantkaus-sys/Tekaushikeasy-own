const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const { query, queryOne } = require('../db/pool');
const { requireAuth, requireStaff, requireSuperAdminOrAcl } = require('../middleware/auth');
const { aiLimiter, uploadLimiter } = require('../middleware/rateLimit');
const { isAllowedUpload } = require('../utils/security');
const config = require('../config/env');
const groqAi = require('../integrations/groqAi');
const r2Storage = require('../integrations/r2Storage');
const firebaseService = require('../integrations/firebaseService');
const whatsappService = require('../integrations/whatsappService');
const emailService = require('../integrations/emailService');
const smsService = require('../integrations/smsService');
const chategyHub = require('../realtime/chategyHub');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter(_req, file, cb) {
    if (!isAllowedUpload(file.originalname)) {
      return cb(new Error('Unsupported or potentially unsafe file extension'));
    }
    return cb(null, true);
  }
});

// -----------------------------------------------------------------------------
// 1. AI ASSISTANT, AI REPORTING (GROQ NL->SQL), INTELLICHAT
// -----------------------------------------------------------------------------
router.get('/api/v1/ai/assistant/do-ai', requireAuth, aiLimiter, async (req, res) => {
  try {
    const out = await groqAi.doAiText(req.query.action || 'Improve and polish this text', req.query.text || '');
    res.json({ result: out, Result: out });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/api/v1/ai/assistant/rewrite', requireAuth, aiLimiter, async (req, res) => {
  try {
    const out = await groqAi.doAiText(`Rewrite this cleanly in ${req.query.tone || 'professional'} tone`, req.query.text || '');
    res.json({ result: out, Result: out });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/api/v1/ai/assistant/custom-prompt', requireAuth, aiLimiter, async (req, res) => {
  try {
    const out = await groqAi.doAiText(req.body?.Prompt || 'Summarize', req.body?.Text || req.body?.Context || '');
    res.json({ result: out, Result: out });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/api/v1/ai/reporting/query', requireAuth, requireSuperAdminOrAcl('access_ai_report_engine'), aiLimiter, async (req, res) => {
  try {
    const result = await groqAi.runAiSqlReport(req.body?.Query || 'List recent 10 enquiries');
    res.json(result);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.post('/api/v1/ai/chat/chat', requireAuth, aiLimiter, async (req, res) => {
  try {
    const msg = req.body?.Message || req.body?.Prompt || req.body?.query || 'Hello';
    const reply = await groqAi.completeChat([
      { role: 'system', content: 'You are Teckausigy IntelliChat, an intelligent school ERP & LMS assistant.' },
      { role: 'user', content: msg }
    ]);
    res.json({ Reply: reply, reply, Message: reply });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// -----------------------------------------------------------------------------
// 2. LMS & CLOUDFLARE R2 STORAGE
// -----------------------------------------------------------------------------
router.get('/api/v1/lms/course', requireAuth, async (req, res) => {
  const rows = await query(`SELECT * FROM lms_courses WHERE campus_id = $1 ORDER BY created_at DESC`, [req.auth.CampusId]);
  res.json(rows.rows.map(c => ({ Id: c.id, Title: c.title, Description: c.description, CourseId: c.course_id, IsPublished: c.is_published })));
});

router.post('/api/v1/lms/asset/upload/initiate', requireAuth, requireStaff, uploadLimiter, async (req, res) => {
  const b = req.body || {};
  const fileName = b.FileName || `asset_${Date.now()}.bin`;
  if (!isAllowedUpload(fileName)) return res.status(400).json({ message: 'Unsupported file extension' });
  const key = `${req.auth.CampusId}/lms/${Date.now()}_${fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const asset = await queryOne(
    `INSERT INTO lms_assets (campus_id, title, file_name, mime_type, size_bytes, storage_provider, storage_key, upload_status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'Initiated') RETURNING *`,
    [req.auth.CampusId, b.Title || fileName, fileName, b.ContentType || 'application/octet-stream', b.FileSize || 0, config.storage.provider, key]
  );
  const uploadUrl = await r2Storage.getPresignedUploadUrl(key, b.ContentType || 'application/octet-stream');
  res.json({ AssetId: asset.id, UploadUrl: uploadUrl, Key: key, Provider: config.storage.provider });
});

router.post('/api/v1/lms/asset/upload/complete', requireAuth, requireStaff, async (req, res) => {
  const assetId = req.body?.AssetId;
  await query(`UPDATE lms_assets SET upload_status = 'Completed' WHERE id = $1 AND campus_id = $2`, [assetId, req.auth.CampusId]);
  res.json({ success: true, AssetId: assetId });
});

router.get('/api/v1/lms/asset/upload/:assetId/playback-url', requireAuth, async (req, res) => {
  const asset = await queryOne(`SELECT * FROM lms_assets WHERE id = $1 AND campus_id = $2`, [req.params.assetId, req.auth.CampusId]);
  if (!asset) return res.status(404).json({ message: 'Asset not found' });
  const url = await r2Storage.getPresignedDownloadUrl(asset.storage_key);
  res.json({ Url: url, PlaybackUrl: url, FileName: asset.file_name });
});

router.post('/api/v1/lms/asset/upload-direct', requireAuth, requireStaff, uploadLimiter, (req, res) => {
  upload.single('file')(req, res, async (err) => {
    if (err) return res.status(400).json({ message: err.message || 'Upload validation failed' });
    if (!req.file) return res.status(400).json({ message: 'No file provided' });
    const safeName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    const key = `${req.auth.CampusId}/uploads/${Date.now()}_${safeName}`;
    const stored = await r2Storage.putObject(key, req.file.buffer, req.file.mimetype);
    const asset = await queryOne(
      `INSERT INTO lms_assets (campus_id, title, file_name, mime_type, size_bytes, storage_provider, storage_key, upload_status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'Completed') RETURNING *`,
      [req.auth.CampusId, req.file.originalname, safeName, req.file.mimetype, req.file.size, stored.provider, key]
    );
    const url = await r2Storage.getPresignedDownloadUrl(key);
    return res.json({ AssetId: asset.id, Key: key, Url: url });
  });
});

// -----------------------------------------------------------------------------
// 3. CHATEGY (REAL-TIME SIGNALR + POSTGRES)
// -----------------------------------------------------------------------------
router.get('/api/v1/chategy/unread-count', requireAuth, async (req, res) => {
  const r = await queryOne(`SELECT COUNT(*)::int AS cnt FROM chategy_messages WHERE is_read = false AND sender_user_id != $1`, [req.auth.UserId]);
  res.json(r?.cnt || 0);
});

router.get('/api/v1/chategy/contacts', requireAuth, async (req, res) => {
  const rows = await query(`SELECT id, full_name, username, user_type, thumbnail_url FROM app_users ORDER BY full_name`);
  res.json(rows.rows.map(u => ({ UserId: u.id, Name: u.full_name, UserName: u.username, UserType: u.user_type, ThumbnailUrl: u.thumbnail_url })));
});

router.get('/api/v1/chategy/conversations', requireAuth, async (req, res) => {
  const rows = await query(`SELECT * FROM chategy_conversations WHERE campus_id = $1 ORDER BY last_message_at DESC`, [req.auth.CampusId]);
  res.json(rows.rows.map(c => ({ Id: c.id, Title: c.title, IsGroup: c.is_group, LastMessageAt: c.last_message_at })));
});

router.post('/api/v1/chategy/conversations', requireAuth, async (req, res) => {
  const b = req.body || {};
  const row = await queryOne(
    `INSERT INTO chategy_conversations (campus_id, title, is_group, participants) VALUES ($1, $2, $3, $4::jsonb) RETURNING *`,
    [req.auth.CampusId, b.Title || 'Direct Chat', Boolean(b.IsGroup), JSON.stringify(b.ParticipantIds || [])]
  );
  res.json({ Id: row.id, Title: row.title, IsGroup: row.is_group });
});

router.get('/api/v1/chategy/conversations/:conversationId/messages', requireAuth, async (req, res) => {
  const conv = await queryOne(`SELECT id FROM chategy_conversations WHERE id = $1 AND campus_id = $2`, [req.params.conversationId, req.auth.CampusId]);
  if (!conv) return res.status(404).json({ message: 'Conversation not found' });
  const rows = await query(`SELECT * FROM chategy_messages WHERE conversation_id = $1 ORDER BY created_at ASC`, [req.params.conversationId]);
  res.json(rows.rows.map(m => ({ Id: m.id, ConversationId: m.conversation_id, SenderUserId: m.sender_user_id, SenderName: m.sender_name, Body: m.body, CreatedOn: m.created_at })));
});

router.post('/api/v1/chategy/conversations/:conversationId/messages', requireAuth, async (req, res) => {
  const conv = await queryOne(`SELECT id FROM chategy_conversations WHERE id = $1 AND campus_id = $2`, [req.params.conversationId, req.auth.CampusId]);
  if (!conv) return res.status(404).json({ message: 'Conversation not found' });
  const row = await queryOne(
    `INSERT INTO chategy_messages (conversation_id, sender_user_id, sender_name, body) VALUES ($1, $2, $3, $4) RETURNING *`,
    [req.params.conversationId, req.auth.UserId, req.auth.Name, req.body?.Body || req.body?.Message || '']
  );
  const vm = { Id: row.id, ConversationId: row.conversation_id, SenderUserId: row.sender_user_id, SenderName: row.sender_name, Body: row.body, CreatedOn: row.created_at };
  chategyHub.broadcastEvent('ReceiveMessage', [vm]);
  res.json(vm);
});

// -----------------------------------------------------------------------------
// 4. WHATSAPP CLOUD API, SMS (TWILIO), EMAIL (GMAIL SMTP)
// -----------------------------------------------------------------------------
router.get('/api/v1/notifications/whatsapp/chats/webhook-url', requireAuth, requireStaff, (req, res) => {
  res.json({ WebhookUrl: `${config.appBaseUrl}/api/webhook/chat/${req.auth.CampusId}/whatsapp` });
});

router.get('/api/v1/notifications/whatsapp/chats/sessions', requireAuth, requireStaff, async (req, res) => {
  const rows = await query(`SELECT * FROM whatsapp_sessions WHERE campus_id = $1 ORDER BY last_message_at DESC`, [req.auth.CampusId]);
  res.json(rows.rows.map(s => ({ Id: s.id, PhoneNumber: s.phone_number, ProfileName: s.profile_name, UnreadCount: s.unread_count, IsActive: s.is_active, LastMessageAt: s.last_message_at })));
});

router.get('/api/v1/notification/template/whatsapp', requireAuth, requireStaff, async (req, res) => {
  const rows = await query(`SELECT * FROM whatsapp_templates WHERE campus_id = $1 ORDER BY name`, [req.auth.CampusId]);
  res.json(rows.rows.map(t => ({ Id: t.id, Name: t.name, Event: t.event, LanguageCode: t.language_code, BodyText: t.body_text, Status: t.status, IsEnabled: t.is_enabled })));
});

router.post('/api/v1/notification/template/whatsapp/sync', requireAuth, requireStaff, async (req, res) => {
  try {
    const templates = await whatsappService.fetchMetaTemplates();
    for (const t of templates) {
      await query(
        `INSERT INTO whatsapp_templates (campus_id, name, language_code, body_text, status)
         VALUES ($1, $2, $3, $4, $5)`,
        [req.auth.CampusId, t.name, t.language || 'en', JSON.stringify(t.components || []), t.status || 'APPROVED']
      );
    }
    res.json({ synced: templates.length, templates });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/api/v1/notifications/whatsapp/send', requireAuth, requireStaff, async (req, res) => {
  const out = await whatsappService.sendTextMessage({ to: req.body?.To || req.body?.PhoneNumber, text: req.body?.Message || '', campusId: req.auth.CampusId });
  res.json(out);
});

router.get(['/api/v1/webhook/:campusId/whatsapp', '/api/webhook/chat/:campusId/whatsapp'], (req, res) => {
  if (req.query['hub.verify_token'] === config.whatsapp.verifyToken) {
    return res.status(200).send(req.query['hub.challenge']);
  }
  res.status(403).end();
});

router.post(['/api/v1/webhook/:campusId/whatsapp', '/api/webhook/chat/:campusId/whatsapp'], async (req, res) => {
  const entry = req.body?.entry?.[0]?.changes?.[0]?.value;
  const msg = entry?.messages?.[0];
  if (msg) {
    const from = msg.from;
    const text = msg.text?.body || `[${msg.type}]`;
    let sess = await queryOne(`SELECT id FROM whatsapp_sessions WHERE phone_number = $1 LIMIT 1`, [from]);
    if (!sess) {
      sess = await queryOne(`INSERT INTO whatsapp_sessions (campus_id, phone_number, profile_name, unread_count) VALUES ($1, $2, $3, 1) RETURNING id`, [req.params.campusId, from, from]);
    }
    await query(`INSERT INTO whatsapp_messages (session_id, direction, message_text, external_message_id) VALUES ($1, 'Inbound', $2, $3)`, [sess.id, text, msg.id]);
  }
  res.sendStatus(200);
});

router.post('/api/v1/email/send', requireAuth, requireStaff, async (req, res) => {
  const b = req.body || {};
  const out = await emailService.sendEmail({ to: b.To, cc: b.Cc, bcc: b.Bcc, subject: b.Subject, htmlBody: b.HtmlBody, textBody: b.TextBody, campusId: req.auth.CampusId });
  res.json(out);
});

router.post('/api/v1/sms/send', requireAuth, requireStaff, async (req, res) => {
  const out = await smsService.sendSms({ to: req.body?.To || req.body?.Mobile, message: req.body?.Message || '', campusId: req.auth.CampusId });
  res.json(out);
});

// -----------------------------------------------------------------------------
// 5. TRANSPORT FLEET & FIREBASE CUSTOM TOKENS
// -----------------------------------------------------------------------------
router.get('/api/v1/transport-trip/firebase-fleet-token', requireAuth, async (req, res) => {
  try {
    const token = await firebaseService.createCustomToken(req.auth.UserId, { campusId: req.auth.CampusId, role: 'fleet' });
    res.json({ Token: token, token, DatabaseURL: config.firebase.databaseURL });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/api/v1/transport-trip/firebase-token/:tripId', requireAuth, async (req, res) => {
  try {
    const token = await firebaseService.createCustomToken(req.auth.UserId, { tripId: req.params.tripId });
    res.json({ Token: token, token, TripId: req.params.tripId, DatabaseURL: config.firebase.databaseURL });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/api/v1/transport-trip/active-fleet', requireAuth, async (req, res) => {
  const rows = await query(
    `SELECT t.*, v.name AS vehicle_name, v.registration_no, v.driver_name, v.driver_mobile
     FROM transport_trips t JOIN transport_vehicles v ON v.id = t.vehicle_id WHERE t.campus_id = $1`,
    [req.auth.CampusId]
  );
  res.json(rows.rows.map(r => ({
    TripId: r.id, RouteName: r.route_name, VehicleName: r.vehicle_name, VehicleRegistrationNo: r.registration_no,
    DriverName: r.driver_name, DriverMobile: r.driver_mobile, Status: r.status, Lat: Number(r.lat), Lng: Number(r.lng)
  })));
});

router.post('/api/v1/transport-trip/telemetry', requireAuth, async (req, res) => {
  const { TripId, Lat, Lng } = req.body || {};
  if (TripId && Lat && Lng) {
    await query(`UPDATE transport_trips SET lat = $2, lng = $3 WHERE id = $1`, [TripId, Lat, Lng]).catch(() => {});
    await firebaseService.setFleetTelemetry(TripId, { lat: Lat, lng: Lng }).catch(() => {});
  }
  res.json({ success: true });
});

// -----------------------------------------------------------------------------
// 6. HRMS EMPLOYEES & ASSESSMENTS
// -----------------------------------------------------------------------------
router.post(['/api/v1/employee/search', '/api/v1/employee/search-thin'], requireAuth, async (req, res) => {
  const rows = await query(
    `SELECT e.*, d.name AS dept_name, g.name AS desig_name FROM employees e LEFT JOIN departments d ON d.id = e.department_id LEFT JOIN designations g ON g.id = e.designation_id WHERE e.campus_id = $1`,
    [req.auth.CampusId]
  );
  res.json(rows.rows.map(e => ({
    CampusId: e.campus_id,
    Id: e.id,
    EmployeeId: e.id,
    EnrollmentId: e.id,
    EmployeeEnrollmentId: e.id,
    EmployeeCode: e.employee_code,
    IsEnrollmentSystemGenerated: true,
    FirstName: e.first_name,
    MiddleName: e.middle_name || '',
    LastName: e.last_name || '',
    Name: [e.first_name, e.middle_name, e.last_name].filter(Boolean).join(' '),
    Gender: e.gender || 'Male',
    DateOfBirth: e.date_of_birth || '01/01/1990',
    Email: e.email,
    CountryCode: '+91',
    Mobile: e.mobile,
    DateOfJoining: e.date_of_joining || '06/04/2026',
    StaffCategory: e.staff_category || 'Teaching',
    DepartmentId: e.department_id,
    DepartmentName: e.dept_name,
    DesignationId: e.designation_id,
    DesignationName: e.desig_name,
    ShiftName: e.shift_name || 'General Shift',
    ShiftStartTime: e.shift_start || '08:30',
    ShiftEndTime: e.shift_end || '15:30',
    Status: e.status || 'Active'
  })));
});

router.get('/api/v1/department', requireAuth, async (req, res) => {
  const rows = await query(`SELECT * FROM departments WHERE campus_id = $1 ORDER BY name`, [req.auth.CampusId]);
  res.json(rows.rows.map(d => ({ Id: d.id, Name: d.name, Code: d.code })));
});

router.get('/api/v1/designation', requireAuth, async (req, res) => {
  const rows = await query(`SELECT * FROM designations WHERE campus_id = $1 ORDER BY name`, [req.auth.CampusId]);
  res.json(rows.rows.map(d => ({ Id: d.id, Name: d.name, Code: d.code })));
});

router.get('/api/v1/online-assessment', requireAuth, async (req, res) => {
  const rows = await query(`SELECT * FROM online_assessments WHERE campus_id = $1`, [req.auth.CampusId]);
  res.json(rows.rows.map(a => ({ Id: a.id, Title: a.title, Description: a.description, DurationMinutes: a.duration_minutes, TotalMarks: Number(a.total_marks), Status: a.status })));
});

module.exports = router;
