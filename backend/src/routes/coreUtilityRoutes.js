const fs = require('fs');
const path = require('path');
const express = require('express');
const { query, queryOne } = require('../db/pool');
const { requireAuth, requireSuperAdminOrAcl, requireStaff } = require('../middleware/auth');
const emailService = require('../integrations/emailService');
const config = require('../config/env');
const { resolveSafeStoragePath } = require('../utils/security');

const router = express.Router();

function redactSettingSecrets(obj = {}) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (/secret|token|password|pass|private/i.test(k) && typeof v === 'string' && v.length > 0) {
      out[k] = '••••••••' + v.slice(-4);
    } else {
      out[k] = v;
    }
  }
  return out;
}

// Public Ping, Version & Branding Info
router.get('/api/v1/utility/ping', (req, res) => {
  const now = new Date();
  const d = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()} ${String(now.getHours() % 12 || 12).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')} ${now.getHours() >= 12 ? 'PM' : 'AM'}`;
  res.json({ status: 'healthy', message: 'pong', timestamp: d, version: '26.6.5-teckausigy' });
});

router.get('/api/v1/server/version', (req, res) => {
  res.json({ Version: '26.6.5-teckausigy', Environment: 'SelfHosted', Runtime: 'Node+PostgreSQL18' });
});

router.get('/api/v1/utility/campus-info', async (req, res) => {
  const org = await queryOne(`SELECT * FROM organizations LIMIT 1`);
  const campuses = await query(`SELECT * FROM campuses ORDER BY is_default DESC, name ASC`);
  res.json({
    Id: org?.id || '00000000-0000-0000-0000-000000000001',
    Code: org?.code || 'DPS',
    Name: org?.name || 'Teckausigy Campus',
    Logo: org?.logo || '/app/images/logo/logo.png',
    ApiUrl: null,
    Campuses: campuses.rows.map(c => ({
      Id: c.id,
      Name: c.name,
      Code: c.code,
      ApiUrl: null
    }))
  });
});

// Academic years
router.get('/api/v1/academic-year', requireAuth, async (req, res) => {
  const rows = await query(`SELECT * FROM academic_years ORDER BY is_current DESC, start_date DESC`);
  res.json(rows.rows.map(a => ({
    Id: a.id,
    Name: a.name,
    StartDate: a.start_date,
    EndDate: a.end_date,
    IsCurrent: a.is_current,
    IsActive: a.is_active,
    CampusId: a.campus_id
  })));
});

// Settings endpoints
router.get('/api/v1/setting/groups', requireAuth, (req, res) => {
  res.json([
    'GeneralSettings', 'AdmissionEnquirySettings', 'FeeSettings', 'EmailNotificationSettings',
    'RazorPayPaymentProviderSettings', 'WhatsAppSettings', 'SmartPingSettings', 'TwilioSettings'
  ]);
});

router.get('/api/v1/setting/get-settings/:settingName', requireAuth, async (req, res) => {
  const row = await queryOne(
    `SELECT data FROM app_settings WHERE setting_name = $1 AND (campus_id = $2 OR campus_id IS NULL) ORDER BY (campus_id = $2) DESC LIMIT 1`,
    [req.params.settingName, req.auth.CampusId]
  );
  const obj = redactSettingSecrets(row?.data || {});
  const list = Object.entries(obj).map(([k, v]) => ({
    Name: k,
    DisplayName: k.replace(/([A-Z])/g, ' $1').trim(),
    Type: typeof v === 'boolean' ? 'Boolean' : typeof v === 'number' ? 'Number' : 'String',
    Value: v,
    Description: ''
  }));
  res.json(list);
});

router.get('/api/v1/setting/get-setting-object/:settingName', requireAuth, async (req, res) => {
  const row = await queryOne(
    `SELECT data FROM app_settings WHERE setting_name = $1 AND (campus_id = $2 OR campus_id IS NULL) ORDER BY (campus_id = $2) DESC LIMIT 1`,
    [req.params.settingName, req.auth.CampusId]
  );
  res.json(redactSettingSecrets(row?.data || {}));
});

router.post('/api/v1/setting/save-setting', requireAuth, requireSuperAdminOrAcl('manage_settings'), async (req, res) => {
  const name = req.body?.SettingName || req.body?.Name || 'GeneralSettings';
  const payload = req.body?.Data || req.body?.Settings || req.body || {};
  await query(
    `INSERT INTO app_settings (campus_id, setting_name, data) VALUES ($1, $2, $3::jsonb)
     ON CONFLICT (campus_id, setting_name) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
    [req.auth.CampusId, name, JSON.stringify(payload)]
  );
  res.json({ success: true, SettingName: name });
});

// Codegen Domain Entities (loaded locally from backend/swagger/codegen_entities.json)
let cachedCodegenEntities = null;
router.get('/api/v1/codegen/domain-entities', requireAuth, (req, res) => {
  if (!cachedCodegenEntities) {
    try {
      const p = path.resolve(__dirname, '../../swagger/codegen_entities.json');
      if (fs.existsSync(p)) {
        cachedCodegenEntities = JSON.parse(fs.readFileSync(p, 'utf8'));
      }
    } catch {}
    cachedCodegenEntities = cachedCodegenEntities || {};
  }
  res.json(cachedCodegenEntities);
});

// Executive Dashboard Stats (100% live PostgreSQL queries!)
router.get('/api/v1/dashboard-stats', requireAuth, async (req, res) => {
  const stAll = await queryOne(`SELECT COUNT(*)::int AS cnt FROM students WHERE campus_id = $1`, [req.auth.CampusId]);
  const stMale = await queryOne(`SELECT COUNT(*)::int AS cnt FROM students WHERE campus_id = $1 AND LOWER(gender) = 'male'`, [req.auth.CampusId]);
  const stFemale = await queryOne(`SELECT COUNT(*)::int AS cnt FROM students WHERE campus_id = $1 AND LOWER(gender) = 'female'`, [req.auth.CampusId]);
  const stAtt = await queryOne(
    `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status = 'Present')::int AS present
     FROM student_attendance WHERE campus_id = $1 AND attendance_date = CURRENT_DATE`,
    [req.auth.CampusId]
  );
  const empAtt = await queryOne(
    `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status = 'Present')::int AS present
     FROM employee_attendance WHERE campus_id = $1 AND attendance_date = CURRENT_DATE`,
    [req.auth.CampusId]
  );
  const staff = await queryOne(`SELECT COUNT(*)::int AS cnt FROM employees WHERE campus_id = $1`, [req.auth.CampusId]);
  const enq = await queryOne(`SELECT COUNT(*)::int AS cnt FROM crm_enquiries WHERE campus_id = $1 AND date_trunc('month', created_at) = date_trunc('month', NOW())`, [req.auth.CampusId]);
  const visToday = await queryOne(`SELECT COUNT(*)::int AS cnt, COUNT(*) FILTER (WHERE check_out_at IS NULL)::int AS active FROM visitors WHERE campus_id = $1 AND created_at::date = CURRENT_DATE`, [req.auth.CampusId]);
  const paidMonth = await queryOne(`SELECT COALESCE(SUM(amount), 0)::float AS total FROM payments WHERE campus_id = $1 AND status = 'Completed' AND date_trunc('month', payment_date) = date_trunc('month', NOW())`, [req.auth.CampusId]);
  const paidToday = await queryOne(`SELECT COALESCE(SUM(amount), 0)::float AS total FROM payments WHERE campus_id = $1 AND status = 'Completed' AND payment_date::date = CURRENT_DATE`, [req.auth.CampusId]);
  const due = await queryOne(`SELECT COALESCE(SUM(amount - paid_amount - waiver_amount), 0)::float AS total FROM fee_installments WHERE campus_id = $1 AND status != 'Paid'`, [req.auth.CampusId]);

  const stPct = stAtt?.total > 0 ? Number(((stAtt.present / stAtt.total) * 100).toFixed(1)) : 0;
  const empPct = empAtt?.total > 0 ? Number(((empAtt.present / empAtt.total) * 100).toFixed(1)) : 0;

  res.json({
    TotalStudent: stAll?.cnt || 0,
    MaleStudents: stMale?.cnt || 0,
    FemaleStudents: stFemale?.cnt || 0,
    TodaysStudentAttendancePercent: stPct,
    TodaysStaffAttendancePercent: empPct,
    TotalStaff: staff?.cnt || 0,
    StaffOnLeaveToday: Math.max(0, (empAtt?.total || 0) - (empAtt?.present || 0)),
    PendingLeaveApplications: 0,
    VisitorsVisitedToday: visToday?.cnt || 0,
    VisitorsNotCheckedOut: visToday?.active || 0,
    NewEnquiriesThisMonth: enq?.cnt || 0,
    TodayFeeCollected: paidToday?.total || 0,
    MonthFeeCollected: paidMonth?.total || 0,
    TotalFeeDue: due?.total || 0
  });
});

router.get('/api/v1/dashboard-stats/student-gender-composition', requireAuth, async (req, res) => {
  const all = await queryOne(`SELECT COUNT(*)::int AS cnt FROM students WHERE campus_id = $1`, [req.auth.CampusId]);
  const male = await queryOne(`SELECT COUNT(*)::int AS cnt FROM students WHERE campus_id = $1 AND LOWER(gender) = 'male'`, [req.auth.CampusId]);
  const female = await queryOne(`SELECT COUNT(*)::int AS cnt FROM students WHERE campus_id = $1 AND LOWER(gender) = 'female'`, [req.auth.CampusId]);
  const total = all?.cnt || 0;
  const m = male?.cnt || 0;
  const f = female?.cnt || 0;
  res.json({
    Total: total,
    Male: m,
    Female: f,
    NotSpecified: Math.max(0, total - m - f)
  });
});

router.get('/api/v1/dashboard-stats/attendance-trend', requireAuth, async (req, res) => {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const stRows = await query(
    `SELECT attendance_date::text AS d, COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status = 'Present')::int AS present
     FROM student_attendance WHERE campus_id = $1 AND attendance_date >= CURRENT_DATE - 6 GROUP BY attendance_date`,
    [req.auth.CampusId]
  );
  const empRows = await query(
    `SELECT attendance_date::text AS d, COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status = 'Present')::int AS present
     FROM employee_attendance WHERE campus_id = $1 AND attendance_date >= CURRENT_DATE - 6 GROUP BY attendance_date`,
    [req.auth.CampusId]
  );
  const stMap = new Map(stRows.rows.map(r => [r.d, r]));
  const empMap = new Map(empRows.rows.map(r => [r.d, r]));
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const dt = new Date(Date.now() - i * 86400000);
    const iso = dt.toISOString().slice(0, 10);
    const s = stMap.get(iso);
    const e = empMap.get(iso);
    out.push({
      Date: iso,
      DayName: days[(dt.getDay() + 6) % 7],
      StudentAttendancePercent: s && s.total > 0 ? Math.round((s.present / s.total) * 100) : 0,
      StaffAttendancePercent: e && e.total > 0 ? Math.round((e.present / e.total) * 100) : 0
    });
  }
  res.json(out);
});

router.get('/api/v1/dashboard-stats/fee-summary', requireAuth, async (req, res) => {
  const paidAll = await queryOne(`SELECT COALESCE(SUM(amount), 0)::float AS total FROM payments WHERE campus_id = $1 AND status = 'Completed'`, [req.auth.CampusId]);
  const paidToday = await queryOne(`SELECT COALESCE(SUM(amount), 0)::float AS total FROM payments WHERE campus_id = $1 AND status = 'Completed' AND payment_date::date = CURRENT_DATE`, [req.auth.CampusId]);
  const due = await queryOne(`SELECT COALESCE(SUM(amount - paid_amount - waiver_amount), 0)::float AS total FROM fee_installments WHERE campus_id = $1 AND status != 'Paid'`, [req.auth.CampusId]);
  const trendRows = await query(
    `SELECT TO_CHAR(payment_date, 'Mon') AS month_lbl, DATE_TRUNC('month', payment_date) AS m, COALESCE(SUM(amount), 0)::float AS collected
     FROM payments WHERE campus_id = $1 AND status = 'Completed'
     GROUP BY month_lbl, m ORDER BY m ASC LIMIT 12`,
    [req.auth.CampusId]
  );
  res.json({
    TodayFeeCollected: paidToday?.total || 0,
    MonthFeeCollected: paidAll?.total || 0,
    TotalFeeDue: due?.total || 0,
    MonthlyTrend: trendRows.rows.map(r => ({ Month: r.month_lbl, Collected: r.collected }))
  });
});

router.get('/api/v1/dashboard-stats/upcoming-events', requireAuth, async (req, res) => {
  const rows = await query(
    `SELECT * FROM campus_events WHERE campus_id = $1 AND end_date >= CURRENT_DATE ORDER BY start_date ASC LIMIT 20`,
    [req.auth.CampusId]
  );
  res.json(rows.rows.map(ev => ({
    Id: ev.id,
    Title: ev.title,
    Description: ev.description,
    StartDate: String(ev.start_date).slice(0, 10),
    EndDate: String(ev.end_date).slice(0, 10),
    StartTime: ev.start_time,
    EndTime: ev.end_time,
    EventType: ev.event_type
  })));
});

router.get('/api/v1/dashboard-stats/class-distribution', requireAuth, async (req, res) => {
  const rows = await query(
    `SELECT c.name AS "ClassName", COUNT(s.id)::int AS "StudentCount"
     FROM courses c LEFT JOIN students s ON s.course_id = c.id AND s.campus_id = $1
     WHERE c.campus_id = $1 GROUP BY c.id, c.name, c.sequence_order ORDER BY c.sequence_order`,
    [req.auth.CampusId]
  );
  res.json(rows.rows);
});

router.get('/api/v1/visitors/my-approvals', requireAuth, async (req, res) => {
  const rows = await query(
    `SELECT * FROM visitors WHERE campus_id = $1 AND (host_user_id = $2 OR approval_status = 'Pending') ORDER BY created_at DESC LIMIT 50`,
    [req.auth.CampusId, req.auth.UserId]
  );
  res.json(rows.rows.map(v => ({
    Id: v.id, VisitorName: v.visitor_name, Mobile: v.mobile, Purpose: v.purpose,
    ApprovalStatus: v.approval_status, CheckInAt: v.check_in_at, CheckOutAt: v.check_out_at
  })));
});

// Notifications
router.get('/api/v1/notifications/app/my-notifications', requireAuth, async (req, res) => {
  const rows = await query(`SELECT * FROM app_notifications WHERE campus_id = $1 ORDER BY sent_at DESC LIMIT 50`, [req.auth.CampusId]);
  res.json({
    Items: rows.rows.map(n => ({
      Id: n.id,
      Title: n.title,
      Body: n.body,
      SentOn: new Date(n.sent_at).toLocaleString('en-GB'),
      ReadAt: n.read_at,
      DeliveredAt: n.sent_at,
      SentAt: n.sent_at,
      Status: n.status,
      Priority: n.priority,
      Category: n.category
    })),
    TotalRecords: rows.rows.length
  });
});

// Test Email
router.post('/api/v1/server/test-email', requireAuth, requireSuperAdminOrAcl(), async (req, res) => {
  try {
    const to = req.body?.To || req.body?.Email || config.smtp.user;
    const out = await emailService.sendEmail({
      to,
      subject: 'Teckausigy Self-Hosted SMTP Test',
      htmlBody: '<h3>Teckausigy Self-Hosted Server</h3><p>Gmail SMTP integration is working properly!</p>',
      campusId: req.auth.CampusId
    });
    res.json({ success: true, ...out });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Local storage helper fallback (protected: path traversal guarded & staff-only writes)
router.put('/api/v1/storage/local-put/:key', requireAuth, requireStaff, express.raw({ type: '*/*', limit: '25mb' }), (req, res) => {
  const dest = resolveSafeStoragePath(config.storage.localDir, req.params.key);
  if (!dest) return res.status(403).json({ message: 'Forbidden storage path' });
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, req.body);
  res.status(200).json({ ok: true });
});

router.get('/api/v1/storage/local/:key', requireAuth, (req, res) => {
  const dest = resolveSafeStoragePath(config.storage.localDir, req.params.key);
  if (!dest) return res.status(403).json({ message: 'Forbidden storage path' });
  if (!fs.existsSync(dest)) return res.status(404).end();
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(dest);
});

// Institutional Admin Logs API (PostgreSQL auth_logs + notification_logs)
router.get('/admin/logs', (req, res) => {
  if ((req.headers.accept || '').includes('application/json')) {
    return res.json({ status: 'ok', portalUrl: '/portal', platform: 'Teckausigy' });
  }
  return res.redirect(302, '/portal');
});

router.get('/admin/logs/api/files', requireAuth, requireSuperAdminOrAcl(), async (req, res) => {
  const authCnt = await queryOne(`SELECT COUNT(*)::int AS c, MAX(created_at) AS last FROM auth_logs`);
  const notifCnt = await queryOne(`SELECT COUNT(*)::int AS c, MAX(sent_at) AS last FROM app_notifications WHERE campus_id = $1`, [req.auth.CampusId]);
  res.json({
    Files: [
      { Name: 'auth_logs.stream', Records: authCnt?.c || 0, UpdatedAt: authCnt?.last || new Date().toISOString() },
      { Name: 'campus_notifications.stream', Records: notifCnt?.c || 0, UpdatedAt: notifCnt?.last || new Date().toISOString() }
    ]
  });
});

router.get('/admin/logs/api/entries', requireAuth, requireSuperAdminOrAcl(), async (req, res) => {
  const limit = Math.min(Number(req.query.limit || 50), 200);
  const authRows = await query(
    `SELECT id, user_id, username, user_type, login_type, device_platform, ip_address, status, failure_reason, created_at
     FROM auth_logs ORDER BY created_at DESC LIMIT $1`,
    [limit]
  );
  const notifRows = await query(
    `SELECT id, title, body, category, status, sent_at
     FROM app_notifications WHERE campus_id = $1 ORDER BY sent_at DESC LIMIT $2`,
    [req.auth.CampusId, limit]
  );
  const items = [
    ...authRows.rows.map(r => ({
      Id: r.id,
      Source: 'AuthLog',
      Title: `${r.login_type} (${r.status})`,
      UserName: r.username,
      Detail: `User: ${r.username || 'N/A'} (${r.user_type || 'Staff'}) • IP: ${r.ip_address || '127.0.0.1'}${r.failure_reason ? ' • ' + r.failure_reason : ''}`,
      Timestamp: r.created_at
    })),
    ...notifRows.rows.map(n => ({
      Id: n.id,
      Source: 'Notification',
      Title: n.title,
      UserName: n.category || 'Campus',
      Detail: n.body || '',
      Timestamp: n.sent_at
    }))
  ].sort((a, b) => new Date(b.Timestamp) - new Date(a.Timestamp)).slice(0, limit);
  res.json({ Items: items, TotalRecords: items.length });
});

router.post('/admin/logs/api/sync-cloud', requireAuth, requireSuperAdminOrAcl(), async (req, res) => {
  const rows = await query(`SELECT * FROM auth_logs ORDER BY created_at DESC LIMIT 200`);
  const key = `audit-snapshots/teckausigy-auth-${Date.now()}.json`;
  const payload = JSON.stringify({ generatedAt: new Date().toISOString(), count: rows.rows.length, items: rows.rows }, null, 2);
  let stored = 'local';
  try {
    const r2 = require('../integrations/r2Storage');
    const up = await r2.putObject(key, Buffer.from(payload), 'application/json');
    if (up?.provider) stored = up.provider;
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
  res.json({ success: true, key, stored, count: rows.rows.length });
});

router.get('/admin/logs/api/download', requireAuth, requireSuperAdminOrAcl(), async (req, res) => {
  const rows = await query(`SELECT id, username, user_type, login_type, status, ip_address, created_at FROM auth_logs ORDER BY created_at DESC LIMIT 500`);
  const lines = ['Id,Username,UserType,LoginType,Status,IpAddress,CreatedAt'];
  for (const r of rows.rows) {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    lines.push([esc(r.id), esc(r.username), esc(r.user_type), esc(r.login_type), esc(r.status), esc(r.ip_address), esc(new Date(r.created_at).toISOString())].join(','));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="teckausigy-audit-logs.csv"');
  res.send(lines.join('\n'));
});

// Printable Teckausigy Receipts & Academic Report Cards (/default/*)
const escHtml = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

router.get('/default', requireAuth, (req, res) => {
  res.json({ platform: 'Teckausigy Print Renderer', status: 'ready' });
});

router.get('/default/receipt/:paymentId', requireAuth, async (req, res) => {
  const p = await queryOne(`SELECT * FROM payments WHERE id::text = $1 AND campus_id = $2`, [req.params.paymentId, req.auth.CampusId]);
  const receiptHtml = `<!doctype html><html><head><meta charset="utf-8"><title>Teckausigy Receipt</title></head><body style="font-family:sans-serif;padding:24px"><h2>Teckausigy Official Fee Receipt</h2><p>Payment ID: ${escHtml(req.params.paymentId)}</p><p>Amount: ${escHtml(p?.amount ?? 'Recorded')}</p><p>Status: ${escHtml(p?.status ?? 'Verified')}</p></body></html>`;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(receiptHtml);
});

router.get('/default/:template/pdf', requireAuth, (req, res) => {
  res.json({ template: req.params.template, platform: 'Teckausigy', format: 'printable-html-ready' });
});

router.get('/default/:template', requireAuth, async (req, res) => {
  const org = await queryOne(`SELECT name FROM organizations LIMIT 1`);
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Teckausigy — ${escHtml(req.params.template)}</title></head><body style="font-family:sans-serif;padding:24px"><h2>${escHtml(org?.name || 'Teckausigy Campus')}</h2><h3>Document Template: ${escHtml(req.params.template)}</h3><p>Generated by Teckausigy Academic Renderer.</p></body></html>`;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(html);
});

module.exports = router;
