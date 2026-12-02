const express = require('express');
const { query, queryOne } = require('../db/pool');
const { requireAuth, requireStaff } = require('../middleware/auth');
const { webhookLimiter } = require('../middleware/rateLimit');
const { safeEqualText } = require('../utils/security');
const config = require('../config/env');
const razorpayService = require('../integrations/razorpayService');
const emailService = require('../integrations/emailService');
const whatsappService = require('../integrations/whatsappService');

const router = express.Router();
router.use(['/api/v1/crm-admission-stage', '/api/v1/crm-config', '/api/v1/crm-course-documents', '/api/v1/crm-webhook', '/api/v1/enquiry', '/api/v1/enquiry-agents'], requireAuth, requireStaff);

function splitName(fullName = '') {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  return {
    first: parts[0] || 'Lead',
    middle: parts.length > 2 ? parts.slice(1, -1).join(' ') : '',
    last: parts.length > 1 ? parts[parts.length - 1] : ''
  };
}

function formatEnquiryVM(row) {
  const n = splitName(row.student_name);
  return {
    Id: row.id,
    CampusId: row.campus_id,
    AcademicYearId: row.academic_year_id,
    AcademicYearName: '2026-2027',
    EnquiryNo: row.enquiry_no,
    FirstName: n.first,
    MiddleName: n.middle,
    LastName: n.last,
    FullName: row.student_name,
    StudentName: row.student_name,
    ParentName: row.father_name || 'Parent',
    FatherName: row.father_name,
    MotherName: row.mother_name,
    Mobile: row.mobile,
    CountryCode: '+91',
    Email: row.email,
    Gender: row.gender || 'Male',
    DateOfBirth: row.date_of_birth,
    Area: row.city || '',
    Address: row.address || '',
    Description: row.remarks || '',
    Remarks: row.remarks || '',
    EnquiryDate: row.created_at,
    CourseId: row.course_id,
    CourseName: row.course_name || 'General',
    StageId: row.stage_id,
    StageName: row.stage_name || 'New Lead',
    StageColorCode: row.stage_color || '#3B82F6',
    SlaHours: row.stage_sla || 24,
    StageUpdatedAt: row.stage_entered_at || row.updated_at,
    CounsellorId: row.counsellor_id,
    Counsellor: row.counsellor_name || 'Dinesh Kumar Sharma',
    CallerId: row.caller_id,
    Caller: row.caller_name || 'Dinesh Kumar Sharma',
    Source: row.source || 'Walk-In',
    Reference: row.reference_name,
    LeadPriority: row.lead_priority || 'Warm',
    Provider: row.provider,
    ExternalLeadId: row.external_lead_id,
    UtmSource: row.utm_source,
    UtmMedium: row.utm_medium,
    UtmCampaign: row.utm_campaign,
    Status: row.status || 'Open',
    DisplayOrder: row.sort_order || 0,
    HasActiveOffer: false,
    IsOfferAccepted: false,
    FollowUps: [],
    CreatedOn: row.created_at
  };
}

// Stages
router.get('/api/v1/crm-admission-stage', requireAuth, async (req, res) => {
  const stages = await query(`SELECT * FROM crm_admission_stages WHERE campus_id = $1 ORDER BY sequence_order ASC`, [req.auth.CampusId]);
  const enqs = await query(
    `SELECT e.*, s.name AS stage_name, s.color_code AS stage_color, s.sla_hours AS stage_sla,
            ag.name AS counsellor_name
     FROM crm_enquiries e
     LEFT JOIN crm_admission_stages s ON s.id = e.stage_id
     LEFT JOIN crm_enquiry_agents ag ON ag.id = e.counsellor_id
     WHERE e.campus_id = $1 ORDER BY e.sort_order ASC, e.created_at DESC`,
    [req.auth.CampusId]
  );
  const byStage = new Map();
  for (const e of enqs.rows) {
    if (!byStage.has(e.stage_id)) byStage.set(e.stage_id, []);
    byStage.get(e.stage_id).push(formatEnquiryVM(e));
  }
  res.json(stages.rows.map(s => ({
    Id: s.id,
    Name: s.name,
    SequenceOrder: s.sequence_order,
    ColorCode: s.color_code,
    SlaHours: s.sla_hours,
    IsDefault: s.is_default,
    IsTerminalWon: s.is_terminal_won,
    IsTerminalLost: s.is_terminal_lost,
    Enquiries: byStage.get(s.id) || []
  })));
});

router.get('/api/v1/crm-admission-stage/:id', requireAuth, async (req, res) => {
  const s = await queryOne(`SELECT * FROM crm_admission_stages WHERE id = $1`, [req.params.id]).catch(() => null);
  if (!s) return res.status(404).json({ message: 'Stage not found' });
  res.json({
    Id: s.id, Name: s.name, SequenceOrder: s.sequence_order, ColorCode: s.color_code,
    SlaHours: s.sla_hours, IsDefault: s.is_default, IsTerminalWon: s.is_terminal_won, IsTerminalLost: s.is_terminal_lost
  });
});

router.post('/api/v1/crm-admission-stage', requireAuth, async (req, res) => {
  const b = req.body || {};
  const row = await queryOne(
    `INSERT INTO crm_admission_stages (campus_id, name, sequence_order, color_code, sla_hours, is_default, is_terminal_won, is_terminal_lost)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [req.auth.CampusId, b.Name || 'New Stage', b.SequenceOrder || 10, b.ColorCode || '#3B82F6', b.SlaHours || 24, Boolean(b.IsDefault), Boolean(b.IsTerminalWon), Boolean(b.IsTerminalLost)]
  );
  res.json({ Id: row.id, Name: row.name, SequenceOrder: row.sequence_order, ColorCode: row.color_code, SlaHours: row.sla_hours });
});

router.put('/api/v1/crm-admission-stage', requireAuth, async (req, res) => {
  const b = req.body || {};
  const row = await queryOne(
    `UPDATE crm_admission_stages SET name = COALESCE($2, name), color_code = COALESCE($3, color_code), sla_hours = COALESCE($4, sla_hours)
     WHERE id = $1 RETURNING *`,
    [b.Id, b.Name, b.ColorCode, b.SlaHours]
  );
  res.json(row || { success: true });
});

router.delete('/api/v1/crm-admission-stage/:id', requireAuth, async (req, res) => {
  await query(`DELETE FROM crm_admission_stages WHERE id = $1`, [req.params.id]);
  res.json({ success: true });
});

router.put('/api/v1/crm-admission-stage/reorder', requireAuth, async (req, res) => {
  const list = Array.isArray(req.body) ? req.body : (req.body?.StageIds || []);
  for (let i = 0; i < list.length; i++) {
    const id = typeof list[i] === 'string' ? list[i] : list[i]?.Id;
    if (id) await query(`UPDATE crm_admission_stages SET sequence_order = $2 WHERE id = $1`, [id, i + 1]);
  }
  res.json({ success: true });
});

router.post('/api/v1/crm-admission-stage/initialize-default', requireAuth, async (req, res) => {
  res.json({ success: true });
});

// CRM Configs
router.post('/api/v1/crm-config/search', requireAuth, async (req, res) => {
  const ct = req.body?.ConfigType;
  const rows = ct
    ? await query(`SELECT * FROM crm_configs WHERE campus_id = $1 AND config_type = $2 ORDER BY sequence_order`, [req.auth.CampusId, ct])
    : await query(`SELECT * FROM crm_configs WHERE campus_id = $1 ORDER BY config_type, sequence_order`, [req.auth.CampusId]);
  res.json(rows.rows.map(c => ({ Id: c.id, ConfigType: c.config_type, Name: c.name, Description: c.description, ColorCode: c.color_code, IsActive: c.is_active })));
});

router.post('/api/v1/crm-config', requireAuth, async (req, res) => {
  const b = req.body || {};
  const row = await queryOne(
    `INSERT INTO crm_configs (campus_id, config_type, name, description, color_code, is_active) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [req.auth.CampusId, b.ConfigType || 'LeadSource', b.Name || 'Custom', b.Description || '', b.ColorCode || '#3B82F6', b.IsActive !== false]
  );
  res.json({ Id: row.id, ConfigType: row.config_type, Name: row.name, IsActive: row.is_active });
});

router.delete('/api/v1/crm-config/:id', requireAuth, async (req, res) => {
  await query(`DELETE FROM crm_configs WHERE id = $1`, [req.params.id]);
  res.json({ success: true });
});

// Agents
router.get('/api/v1/enquiry-agents', requireAuth, async (req, res) => {
  const rows = await query(`SELECT * FROM crm_enquiry_agents WHERE campus_id = $1 AND is_deleted = false ORDER BY name`, [req.auth.CampusId]);
  res.json(rows.rows.map(a => ({
    AgentId: a.id,
    Id: a.id,
    Name: a.name,
    EmployeeCode: a.employee_code,
    IsDeleted: a.is_deleted,
    IsCaller: a.is_caller,
    IsCounsellor: a.is_counsellor,
    EmployeeEnrollmentId: a.employee_id
  })));
});

router.post('/api/v1/enquiry-agents', requireAuth, async (req, res) => {
  const b = req.body || {};
  const row = await queryOne(
    `INSERT INTO crm_enquiry_agents (campus_id, employee_id, name, employee_code, is_caller, is_counsellor) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [req.auth.CampusId, b.EmployeeEnrollmentId || null, b.Name || 'Agent', b.EmployeeCode || 'EMP', b.IsCaller !== false, b.IsCounsellor !== false]
  );
  res.json({ AgentId: row.id, Id: row.id, Name: row.name, IsCaller: row.is_caller, IsCounsellor: row.is_counsellor });
});

router.delete('/api/v1/enquiry-agents/:id', requireAuth, async (req, res) => {
  await query(`UPDATE crm_enquiry_agents SET is_deleted = true WHERE id = $1`, [req.params.id]);
  res.json({ success: true });
});

// Stats & Dashboard
router.get('/api/v1/enquiry/stats', requireAuth, async (req, res) => {
  const total = await queryOne(`SELECT COUNT(*)::int AS cnt FROM crm_enquiries WHERE campus_id = $1`, [req.auth.CampusId]);
  const won = await queryOne(`SELECT COUNT(*)::int AS cnt FROM crm_enquiries WHERE campus_id = $1 AND status = 'Won'`, [req.auth.CampusId]);
  const lost = await queryOne(`SELECT COUNT(*)::int AS cnt FROM crm_enquiries WHERE campus_id = $1 AND status = 'Lost'`, [req.auth.CampusId]);
  const today = await queryOne(`SELECT COUNT(*)::int AS cnt FROM crm_enquiries WHERE campus_id = $1 AND created_at::date = CURRENT_DATE`, [req.auth.CampusId]);
  const pendingFu = await queryOne(`SELECT COUNT(*)::int AS cnt FROM crm_enquiry_followups WHERE campus_id = $1 AND is_completed = false`, [req.auth.CampusId]);
  res.json({
    TotalEnquiries: total?.cnt || 0,
    NewEnquiries: Math.max(0, (total?.cnt || 0) - (won?.cnt || 0) - (lost?.cnt || 0)),
    InProgressEnquiries: Math.max(0, (total?.cnt || 0) - (won?.cnt || 0) - (lost?.cnt || 0)),
    ConvertedEnquiries: won?.cnt || 0,
    LostEnquiries: lost?.cnt || 0,
    FollowUpsPending: pendingFu?.cnt || 0,
    EnquiriesToday: today?.cnt || 0
  });
});

router.get('/api/v1/enquiry/dashboard-data', requireAuth, async (req, res) => {
  const total = await queryOne(`SELECT COUNT(*)::int AS cnt FROM crm_enquiries WHERE campus_id = $1`, [req.auth.CampusId]);
  const won = await queryOne(`SELECT COUNT(*)::int AS cnt FROM crm_enquiries WHERE campus_id = $1 AND status = 'Won'`, [req.auth.CampusId]);
  const pendingFu = await queryOne(`SELECT COUNT(*)::int AS cnt FROM crm_enquiry_followups WHERE campus_id = $1 AND is_completed = false`, [req.auth.CampusId]);
  const today = await queryOne(`SELECT COUNT(*)::int AS cnt FROM crm_enquiries WHERE campus_id = $1 AND created_at::date = CURRENT_DATE`, [req.auth.CampusId]);
  const acts = await query(
    `SELECT f.*, e.student_name FROM crm_enquiry_followups f
     JOIN crm_enquiries e ON e.id = f.enquiry_id
     WHERE f.campus_id = $1 ORDER BY f.created_at DESC LIMIT 15`,
    [req.auth.CampusId]
  );
  const t = total?.cnt || 0;
  const w = won?.cnt || 0;
  res.json({
    TotalEnquiries: t,
    TotalEnquiriesChange: 100,
    ConversionRate: t > 0 ? Number(((w / t) * 100).toFixed(1)) : 0,
    ConversionRateChange: 0,
    FollowUpsPending: pendingFu?.cnt || 0,
    EnquiriesToday: today?.cnt || 0,
    EnquiriesTodayChange: 0,
    RecentActivities: acts.rows.map(a => ({
      Id: a.id,
      ActivityType: a.activity_type,
      EnquiryId: a.enquiry_id,
      StudentName: a.student_name,
      Description: a.description,
      CreatedOn: new Date(a.created_at).toLocaleString('en-GB'),
      CreatedByName: a.created_by_name
    }))
  });
});

// POST /api/v1/enquiry/search (Returns RAW ARRAY matching Swagger!)
router.post('/api/v1/enquiry/search', requireAuth, async (req, res) => {
  const search = (req.body?.SearchText || req.body?.Keyword || req.body?.FreeText || '').trim();
  const stageId = req.body?.StageId || null;
  const where = ['e.campus_id = $1'];
  const params = [req.auth.CampusId];
  if (search) {
    params.push(`%${search}%`);
    where.push(`(e.student_name ILIKE $${params.length} OR e.mobile ILIKE $${params.length} OR e.enquiry_no ILIKE $${params.length})`);
  }
  if (stageId) {
    params.push(stageId);
    where.push(`e.stage_id = $${params.length}`);
  }
  const rows = await query(
    `SELECT e.*, s.name AS stage_name, s.color_code AS stage_color, s.sla_hours AS stage_sla,
            ag.name AS counsellor_name
     FROM crm_enquiries e
     LEFT JOIN crm_admission_stages s ON s.id = e.stage_id
     LEFT JOIN crm_enquiry_agents ag ON ag.id = e.counsellor_id
     WHERE ${where.join(' AND ')} ORDER BY e.created_at DESC LIMIT 100`,
    params
  );
  res.json(rows.rows.map(formatEnquiryVM));
});

router.get('/api/v1/enquiry/admission', requireAuth, async (req, res) => {
  const rows = await query(`SELECT * FROM crm_enquiries WHERE campus_id = $1 ORDER BY created_at DESC LIMIT 50`, [req.auth.CampusId]);
  res.json(rows.rows.map(formatEnquiryVM));
});

router.get('/api/v1/enquiry/:id', requireAuth, async (req, res) => {
  const row = await queryOne(
    `SELECT e.*, s.name AS stage_name, s.color_code AS stage_color, s.sla_hours AS stage_sla
     FROM crm_enquiries e LEFT JOIN crm_admission_stages s ON s.id = e.stage_id WHERE e.id = $1 AND e.campus_id = $2`,
    [req.params.id, req.auth.CampusId]
  ).catch(() => null);
  if (!row) return res.status(404).json({ message: 'Enquiry not found' });
  const followups = await query(`SELECT * FROM crm_enquiry_followups WHERE enquiry_id = $1 AND campus_id = $2 ORDER BY created_at DESC`, [row.id, req.auth.CampusId]);
  res.json({
    ...formatEnquiryVM(row),
    ProgramPreferences: [],
    ApplicationDocuments: [],
    StageHistories: [],
    FollowUps: followups.rows.map(f => ({
      Id: f.id, ActivityType: f.activity_type, Channel: f.channel, Description: f.description,
      NextFollowUpDate: f.next_followup_date, CreatedByName: f.created_by_name, CreatedOn: f.created_at
    }))
  });
});

router.get('/api/v1/enquiry/:id/stage-history', requireAuth, async (req, res) => res.json([]));
router.get('/api/v1/enquiry/:id/documents', requireAuth, async (req, res) => res.json([]));
router.get('/api/v1/enquiry/:id/payments', requireAuth, async (req, res) => {
  const rows = await query(`SELECT * FROM crm_enquiry_payments WHERE enquiry_id = $1 ORDER BY created_at DESC`, [req.params.id]);
  res.json(rows.rows.map(p => ({ Id: p.id, DemandNumber: p.demand_number, ReceiptNumber: p.receipt_number, Category: p.category, Amount: Number(p.amount), Status: p.status, PaymentMode: p.payment_mode })));
});

router.post('/api/v1/enquiry', requireAuth, async (req, res) => {
  const b = req.body || {};
  const fullName = b.FullName || b.StudentName || [b.FirstName, b.MiddleName, b.LastName].filter(Boolean).join(' ') || 'Unnamed Lead';
  const defStage = b.StageId || (await queryOne(`SELECT id FROM crm_admission_stages WHERE campus_id = $1 ORDER BY is_default DESC, sequence_order ASC LIMIT 1`, [req.auth.CampusId]))?.id;
  let courseName = b.CourseName || '';
  if (b.CourseId && !courseName) {
    const c = await queryOne(`SELECT name FROM courses WHERE id = $1`, [b.CourseId]);
    courseName = c?.name || '';
  }
  const enqNo = `ENQ-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
  const row = await queryOne(
    `INSERT INTO crm_enquiries (campus_id, academic_year_id, enquiry_no, student_name, father_name, mother_name, mobile, email, gender, city, address, course_id, course_name, stage_id, counsellor_id, caller_id, source, lead_priority, remarks)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19) RETURNING *`,
    [req.auth.CampusId, req.auth.AcademicYearId, enqNo, fullName, b.ParentName || b.FatherName || null, b.MotherName || null, b.Mobile || '0000000000', b.Email || null, b.Gender || 'Male', b.Area || b.City || null, b.Address || null, b.CourseId || null, courseName, defStage, b.CounsellorId || null, b.CallerId || null, b.Source || 'Manual', b.LeadPriority || 'Warm', b.Remarks || b.Description || null]
  );
  await query(
    `INSERT INTO crm_enquiry_followups (campus_id, enquiry_id, activity_type, description, created_by_name)
     VALUES ($1, $2, 'EnquiryCreated', $3, $4)`,
    [req.auth.CampusId, row.id, `New admission enquiry received for course: ${courseName || 'General'}`, req.auth.Name]
  );
  res.json(formatEnquiryVM(row));
});

router.put('/api/v1/enquiry', requireAuth, async (req, res) => {
  const b = req.body || {};
  const fullName = b.FullName || b.StudentName || [b.FirstName, b.MiddleName, b.LastName].filter(Boolean).join(' ') || null;
  const row = await queryOne(
    `UPDATE crm_enquiries SET
      student_name = COALESCE($2, student_name), mobile = COALESCE($3, mobile),
      email = COALESCE($4, email), lead_priority = COALESCE($5, lead_priority),
      remarks = COALESCE($6, remarks), updated_at = NOW()
     WHERE id = $1 RETURNING *`,
    [b.Id, fullName, b.Mobile, b.Email, b.LeadPriority, b.Remarks]
  );
  res.json(row ? formatEnquiryVM(row) : { success: true });
});

router.delete('/api/v1/enquiry/:id', requireAuth, async (req, res) => {
  await query(`DELETE FROM crm_enquiries WHERE id = $1 AND campus_id = $2`, [req.params.id, req.auth.CampusId]);
  res.json({ success: true });
});

router.put('/api/v1/enquiry/:id/stage/:stageId', requireAuth, async (req, res) => {
  const st = await queryOne(`SELECT * FROM crm_admission_stages WHERE id = $1 AND campus_id = $2`, [req.params.stageId, req.auth.CampusId]);
  if (!st) return res.status(404).json({ message: 'Stage not found' });
  const newStatus = st.is_terminal_won ? 'Won' : st.is_terminal_lost ? 'Lost' : 'Open';
  const row = await queryOne(
    `UPDATE crm_enquiries SET stage_id = $2, status = $3, stage_entered_at = NOW(), updated_at = NOW() WHERE id = $1 AND campus_id = $4 RETURNING *`,
    [req.params.id, req.params.stageId, newStatus, req.auth.CampusId]
  );
  if (!row) return res.status(404).json({ message: 'Enquiry not found' });
  await query(
    `INSERT INTO crm_enquiry_followups (campus_id, enquiry_id, activity_type, description, created_by_name)
     VALUES ($1, $2, 'StageChanged', $3, $4)`,
    [req.auth.CampusId, req.params.id, `Moved to stage: ${st?.name || req.params.stageId}`, req.auth.Name]
  );
  res.json(row ? formatEnquiryVM({ ...row, stage_name: st?.name }) : { success: true });
});

router.post('/api/v1/enquiry/reorder', requireAuth, async (req, res) => {
  const ids = req.body?.EnquiryIds || [];
  for (let i = 0; i < ids.length; i++) {
    await query(`UPDATE crm_enquiries SET sort_order = $2 WHERE id = $1`, [ids[i], i + 1]);
  }
  res.json({ success: true });
});

router.post('/api/v1/enquiry/followup', requireAuth, async (req, res) => {
  const b = req.body || {};
  const row = await queryOne(
    `INSERT INTO crm_enquiry_followups (campus_id, enquiry_id, activity_type, channel, description, next_followup_date, created_by_name)
     VALUES ($1, $2, 'FollowUpAdded', $3, $4, $5, $6) RETURNING *`,
    [req.auth.CampusId, b.EnquiryId, b.Channel || 'Call', b.Remarks || b.Description || 'Follow-up logged', b.NextFollowUpDate || null, req.auth.Name]
  );
  res.json({ Id: row.id, EnquiryId: row.enquiry_id, Description: row.description, CreatedOn: row.created_at });
});

router.post('/api/v1/enquiry/:id/quick-note', requireAuth, async (req, res) => {
  const note = req.body?.Note || req.body?.Remarks || '';
  const row = await queryOne(
    `INSERT INTO crm_enquiry_followups (campus_id, enquiry_id, activity_type, channel, description, created_by_name)
     VALUES ($1, $2, 'QuickNote', 'Note', $3, $4) RETURNING *`,
    [req.auth.CampusId, req.params.id, note, req.auth.Name]
  );
  res.json({ Id: row.id, Description: row.description });
});

router.post('/api/v1/enquiry/:id/generate-offer', requireAuth, async (req, res) => {
  const b = req.body || {};
  const row = await queryOne(
    `INSERT INTO crm_enquiry_offers (campus_id, enquiry_id, offer_number, seat_lock_amount, scholarship_percent, expiry_date, remarks)
     VALUES ($1, $2, $3, $4, $5, CURRENT_DATE + 7, $6) RETURNING *`,
    [req.auth.CampusId, req.params.id, `OFR-${Date.now()}`, b.OfferSeatLockAmount || 25000, b.OfferScholarshipPercent || 0, b.Remarks || '']
  );
  res.json({ Id: row.id, OfferNumber: row.offer_number, Status: row.status, SeatLockAmount: Number(row.seat_lock_amount) });
});

router.post('/api/v1/enquiry/:id/email-offer', requireAuth, async (req, res) => {
  const enq = await queryOne(`SELECT * FROM crm_enquiries WHERE id = $1`, [req.params.id]);
  if (!enq?.email) return res.status(400).json({ message: 'Lead has no email address' });
  const out = await emailService.sendEmail({
    to: enq.email,
    subject: `Admission Offer — ${enq.student_name} (${enq.course_name || 'Campus'})`,
    htmlBody: `<p>Dear ${enq.student_name},</p><p>Congratulations! Your provisional admission offer is ready at Teckausigy Campus.</p>`,
    campusId: req.auth.CampusId
  });
  res.json({ success: true, ...out });
});

router.post('/api/v1/enquiry/request-payment', requireAuth, async (req, res) => {
  const b = req.body || {};
  const enq = await queryOne(`SELECT * FROM crm_enquiries WHERE id = $1`, [b.EnquiryId]);
  const demandNo = `DEMAND-${Date.now()}`;
  const order = await razorpayService.createOrder({ amountInr: b.Amount || 500, receipt: demandNo });
  const pRow = await queryOne(
    `INSERT INTO crm_enquiry_payments (campus_id, enquiry_id, demand_number, category, amount, status, razorpay_order_id, due_date)
     VALUES ($1, $2, $3, $4, $5, 'Pending', $6, CURRENT_DATE + 7) RETURNING *`,
    [req.auth.CampusId, b.EnquiryId, demandNo, b.Category || 'ApplicationFee', b.Amount || 500, order.id]
  );
  if (enq?.mobile && (b.Channel === 'WhatsApp' || b.SendViaGateway)) {
    await whatsappService.sendTextMessage({
      to: enq.mobile,
      text: `Hello ${enq.student_name}, please pay INR ${b.Amount || 500} for ${b.Category || 'Application Fee'} (Ref: ${demandNo}). Order: ${order.id}`,
      campusId: req.auth.CampusId
    });
  }
  res.json({
    PaymentId: order.id, EnquiryPaymentId: pRow.id, DemandNumber: demandNo,
    EnquiryId: b.EnquiryId, CandidateName: enq?.student_name || '',
    Amount: Number(pRow.amount), Category: pRow.category, DispatchedViaGateway: true
  });
});

router.post('/api/v1/enquiry/:id/convert-to-student', requireAuth, async (req, res) => {
  const enq = await queryOne(`SELECT * FROM crm_enquiries WHERE id = $1 AND campus_id = $2`, [req.params.id, req.auth.CampusId]);
  if (!enq) return res.status(404).json({ message: 'Enquiry not found' });
  const parts = (enq.student_name || 'Student').trim().split(/\s+/);
  const batch = await queryOne(`SELECT id, course_id FROM batches WHERE course_id = $1 LIMIT 1`, [enq.course_id])
    || await queryOne(`SELECT id, course_id FROM batches LIMIT 1`);
  const eno = `DPS/${new Date().getFullYear()}/${String(Math.floor(100 + Math.random() * 900))}`;
  const st = await queryOne(
    `INSERT INTO students (campus_id, academic_year_id, course_id, batch_id, enrollment_no, first_name, last_name, gender, father_name, mobile, email)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
    [req.auth.CampusId, req.auth.AcademicYearId, batch?.course_id || enq.course_id, batch?.id || null, eno, parts[0], parts.slice(1).join(' '), enq.gender, enq.father_name, enq.mobile, enq.email]
  );
  const wonStage = await queryOne(`SELECT id FROM crm_admission_stages WHERE campus_id = $1 AND is_terminal_won = true LIMIT 1`, [req.auth.CampusId]);
  await query(`UPDATE crm_enquiries SET status = 'Won', stage_id = COALESCE($2, stage_id), converted_student_id = $3 WHERE id = $1`, [enq.id, wonStage?.id || null, st.id]);
  res.json({ success: true, StudentEnrollmentId: st.id, EnrollmentNo: eno });
});

router.get('/api/v1/crm-course-documents', requireAuth, async (req, res) => {
  const rows = await query(`SELECT id, name, code FROM courses WHERE campus_id = $1 ORDER BY sequence_order`, [req.auth.CampusId]);
  res.json(rows.rows.map(c => ({ CourseId: c.id, CourseName: c.name, CourseCode: c.code, TotalDocuments: 0, MandatoryDocuments: 0 })));
});

router.get('/api/v1/crm-webhook', requireAuth, async (req, res) => {
  const row = await queryOne(`SELECT * FROM crm_webhook_configs WHERE campus_id = $1 LIMIT 1`, [req.auth.CampusId]);
  const key = row?.api_key || config.crmWebhookApiKey;
  const providers = ['shiksha', 'meta', 'justdial', 'google', 'generic', 'collegedunia', 'collegedekho'].map(p => ({
    Provider: p, DisplayName: p.toUpperCase(), DefaultSourceTag: p,
    WebhookUrl: `/api/v1/crm/webhooks/lead/${p}?api_key=${key}`,
    SamplePayloadJson: JSON.stringify({ student_name: 'Test Lead', mobile: '9876543210', email: 'lead@example.com', course: 'KG-I' }, null, 2),
    Description: `Inbound webhook endpoint for ${p}`
  }));
  res.json({
    Id: row?.id || '00000000-0000-0000-0000-000000000002',
    ApiKey: key, IsAutoAssignmentEnabled: row?.is_auto_assignment_enabled ?? true,
    AssignmentStrategy: row?.assignment_strategy || 'RoundRobin', AllowDuplicateLeads: row?.allow_duplicate_leads ?? false,
    WebhookBaseUrl: '/api/v1/crm/webhooks/lead', SupportedProviders: providers
  });
});

router.post('/api/v1/crm/webhooks/lead/:provider', webhookLimiter, async (req, res) => {
  const apiKey = String(req.query.api_key || req.headers['x-api-key'] || '').trim();
  if (!apiKey) return res.status(401).json({ message: 'Missing CRM webhook api_key' });
  const cfgs = await query(`SELECT * FROM crm_webhook_configs`);
  const cfg = cfgs.rows.find(c => safeEqualText(c.api_key, apiKey));
  if (!cfg) return res.status(401).json({ message: 'Invalid CRM webhook api_key' });
  const b = req.body || {};
  const name = b.student_name || b.name || b.full_name || b.caller_name || b.candidate_name || 'Webhook Lead';
  const mobile = b.mobile || b.mobile_no || b.phone_number || b.caller_mobile || b.contact_no || '9999999999';
  const row = await queryOne(
    `INSERT INTO crm_enquiries (campus_id, enquiry_no, student_name, mobile, email, course_name, stage_id, source, provider, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'Open') RETURNING id, enquiry_no`,
    [cfg.campus_id, `WH-${Date.now()}`, name, mobile, b.email || b.email_address || null, b.course || b.course_interested || 'General', cfg.default_stage_id, req.params.provider, req.params.provider]
  );
  res.json({ success: true, EnquiryId: row.id, EnquiryNo: row.enquiry_no });
});

module.exports = router;
