const express = require('express');
const { query, queryOne } = require('../db/pool');
const { requireAuth, requireStaff } = require('../middleware/auth');

const router = express.Router();

// Reusable JSONB entity CRUD helper backed by PostgreSQL generic_entities
async function listEntity(campusId, entityType, limit = 200) {
  const rows = await query(
    `SELECT * FROM generic_entities WHERE campus_id = $1 AND entity_type = $2 ORDER BY created_at DESC LIMIT $3`,
    [campusId, entityType, limit]
  );
  return rows.rows.map(r => ({ Id: r.id, CampusId: r.campus_id, ...r.data, CreatedOn: r.created_at }));
}

async function createEntity(campusId, entityType, payload = {}) {
  const row = await queryOne(
    `INSERT INTO generic_entities (campus_id, entity_type, data) VALUES ($1, $2, $3::jsonb) RETURNING *`,
    [campusId, entityType, JSON.stringify(payload || {})]
  );
  return { Id: row.id, CampusId: row.campus_id, ...row.data, CreatedOn: row.created_at };
}

async function updateEntity(campusId, id, patch = {}) {
  const row = await queryOne(
    `UPDATE generic_entities SET data = data || $2::jsonb, updated_at = NOW() WHERE id = $1 AND campus_id = $3 RETURNING *`,
    [id, JSON.stringify(patch || {}), campusId]
  );
  return row ? { Id: row.id, CampusId: row.campus_id, ...row.data, UpdatedOn: row.updated_at } : null;
}

async function deleteEntity(campusId, id) {
  await query(`DELETE FROM generic_entities WHERE id = $1 AND campus_id = $2`, [id, campusId]);
  return { success: true };
}

function registerCrud(basePath, entityType, writeGuard = requireStaff) {
  router.get(basePath, requireAuth, async (req, res) => res.json(await listEntity(req.auth.CampusId, entityType)));
  router.post(`${basePath}/search`, requireAuth, async (req, res) => res.json(await listEntity(req.auth.CampusId, entityType)));
  router.post(basePath, requireAuth, writeGuard, async (req, res) => res.json(await createEntity(req.auth.CampusId, entityType, req.body)));
  router.put(basePath, requireAuth, writeGuard, async (req, res) => {
    const id = req.body?.Id || req.body?.id;
    const updated = id ? await updateEntity(req.auth.CampusId, id, req.body) : null;
    res.json(updated || { success: true });
  });
  router.put(`${basePath}/:id`, requireAuth, writeGuard, async (req, res) => {
    const updated = await updateEntity(req.auth.CampusId, req.params.id, req.body);
    res.json(updated || { success: true });
  });
  router.delete(`${basePath}/:id`, requireAuth, writeGuard, async (req, res) => res.json(await deleteEntity(req.auth.CampusId, req.params.id)));
}

// 1. Library Suite
registerCrud('/api/v1/library/book/category', 'LibraryBookCategory');
registerCrud('/api/v1/library/book', 'LibraryBook');
registerCrud('/api/v1/library/book-allocation', 'LibraryAllocation');

// 2. Hostel & Boarding Suite
registerCrud('/api/v1/hostel', 'HostelMaster');
registerCrud('/api/v1/hostelroom', 'HostelRoom');
registerCrud('/api/v1/hostel-allocation', 'HostelAllocation');

// 3. Inventory, Stores & Vendors Suite
registerCrud('/api/v1/inventory/items', 'InventoryItem');
registerCrud('/api/v1/inventory/asset-allocation', 'InventoryAssetAllocation');
registerCrud('/api/v1/vendor', 'VendorMaster');
registerCrud('/api/v1/purchaseorder', 'PurchaseOrder');

// 4. Academics Ops: Timetable, Lesson Plans, Homework & Holidays
registerCrud('/api/v1/timetable', 'TimeTableEntry');
registerCrud('/api/v1/lessonplan', 'LessonPlan');
registerCrud('/api/v1/homework', 'HomeworkAssignment');
registerCrud('/api/v1/holiday', 'CampusHoliday');

// 5. Examinations, Question Banks & Assignments
registerCrud('/api/v1/assessment-question-bank', 'QuestionBank');
registerCrud('/api/v1/assignments', 'StudentAssignment');
registerCrud('/api/v1/exam/schedule', 'ExamSchedule');
registerCrud('/api/v1/exam/marks', 'ExamMarkEntry');

// 6. Doc-Hub: Certificates, ID Cards & Transfer Certificates
registerCrud('/api/v1/certificates', 'IssuedCertificate');
registerCrud('/api/v1/idcards/template', 'IdCardTemplate');
registerCrud('/api/v1/idcards/issue', 'IssuedIdCard');
registerCrud('/api/v1/tc', 'TransferCertificate');

// 7. Student Lifecycle: Houses, Promotions & Releases
registerCrud('/api/v1/house', 'StudentHouse');
registerCrud('/api/v1/student-releases', 'StudentRelease');
router.post('/api/v1/batch-student/promote', requireAuth, requireStaff, async (req, res) => {
  const { StudentIds = [], TargetCourseId, TargetBatchId } = req.body || {};
  let updated = 0;
  for (const sid of StudentIds) {
    const r = await query(
      `UPDATE students SET course_id = COALESCE($2, course_id), batch_id = COALESCE($3, batch_id) WHERE id = $1 AND campus_id = $4`,
      [sid, TargetCourseId || null, TargetBatchId || null, req.auth.CampusId]
    );
    updated += r.rowCount || 0;
  }
  res.json({ success: true, PromotedCount: updated });
});

// 8. HRMS Leaves & Shifts
registerCrud('/api/v1/staff-leaves', 'StaffLeave');
registerCrud('/api/v1/shift', 'StaffShift');

// 9. Finance Extensions: Waivers, Student Wallets & Vouchers
registerCrud('/api/v1/waiver', 'FeeWaiver');
registerCrud('/api/v1/student-fee-wallet', 'StudentFeeWallet');

router.get('/api/v1/voucher', requireAuth, async (req, res) => {
  const rows = await query(`SELECT * FROM vouchers WHERE campus_id = $1 ORDER BY voucher_date DESC, created_at DESC LIMIT 200`, [req.auth.CampusId]);
  res.json(rows.rows.map(v => ({
    Id: v.id,
    VoucherNo: v.voucher_no,
    VoucherType: v.voucher_type,
    VoucherDate: v.voucher_date,
    Amount: Number(v.amount),
    Narration: v.narration
  })));
});

router.post('/api/v1/voucher', requireAuth, requireStaff, async (req, res) => {
  const b = req.body || {};
  const vno = b.VoucherNo || `VCH-${Date.now().toString().slice(-6)}`;
  const row = await queryOne(
    `INSERT INTO vouchers (campus_id, voucher_no, voucher_type, voucher_date, amount, narration)
     VALUES ($1, $2, $3, COALESCE($4::date, CURRENT_DATE), $5, $6) RETURNING *`,
    [req.auth.CampusId, vno, b.VoucherType || 'Receipt', b.VoucherDate || null, Number(b.Amount || 0), b.Narration || '']
  );
  res.json({ Id: row.id, VoucherNo: row.voucher_no, VoucherType: row.voucher_type, VoucherDate: row.voucher_date, Amount: Number(row.amount), Narration: row.narration });
});

// 10. Front Office: Live PostgreSQL Visitors, Gate Passes & Support Service Desk
router.post('/api/v1/visitors/search', requireAuth, async (req, res) => {
  const rows = await query(`SELECT * FROM visitors WHERE campus_id = $1 ORDER BY created_at DESC LIMIT 150`, [req.auth.CampusId]);
  res.json(rows.rows.map(v => ({
    Id: v.id, VisitorName: v.visitor_name, Mobile: v.mobile, Purpose: v.purpose,
    ApprovalStatus: v.approval_status, CheckInAt: v.check_in_at, CheckOutAt: v.check_out_at
  })));
});

router.post('/api/v1/visitors/check-in', requireAuth, requireStaff, async (req, res) => {
  const b = req.body || {};
  const row = await queryOne(
    `INSERT INTO visitors (campus_id, visitor_name, mobile, purpose, host_user_id, approval_status, check_in_at)
     VALUES ($1, $2, $3, $4, $5, 'Approved', NOW()) RETURNING *`,
    [req.auth.CampusId, b.VisitorName || 'Guest Visitor', b.Mobile || '', b.Purpose || 'Campus Visit', req.auth.UserId]
  );
  res.json({ Id: row.id, VisitorName: row.visitor_name, Mobile: row.mobile, Purpose: row.purpose, ApprovalStatus: row.approval_status, CheckInAt: row.check_in_at });
});

router.post('/api/v1/visitors/check-out/:id', requireAuth, requireStaff, async (req, res) => {
  const row = await queryOne(`UPDATE visitors SET check_out_at = NOW() WHERE id = $1 AND campus_id = $2 RETURNING *`, [req.params.id, req.auth.CampusId]);
  res.json({ success: true, CheckOutAt: row?.check_out_at });
});

registerCrud('/api/v1/front-office/student-gate-pass', 'StudentGatePass');
registerCrud('/api/v1/service-request', 'ServiceDeskTicket');

// 11. CMS, Campus Events & Tasks
router.get('/api/v1/cms/event', requireAuth, async (req, res) => {
  const rows = await query(`SELECT * FROM campus_events WHERE campus_id = $1 ORDER BY start_date DESC LIMIT 100`, [req.auth.CampusId]);
  res.json(rows.rows.map(ev => ({
    Id: ev.id, Title: ev.title, Description: ev.description,
    StartDate: String(ev.start_date).slice(0, 10), EndDate: String(ev.end_date).slice(0, 10), EventType: ev.event_type
  })));
});

router.post('/api/v1/cms/event', requireAuth, requireStaff, async (req, res) => {
  const b = req.body || {};
  const row = await queryOne(
    `INSERT INTO campus_events (campus_id, title, description, start_date, end_date, event_type)
     VALUES ($1, $2, $3, COALESCE($4::date, CURRENT_DATE), COALESCE($5::date, CURRENT_DATE), $6) RETURNING *`,
    [req.auth.CampusId, b.Title || 'Campus Event', b.Description || '', b.StartDate || null, b.EndDate || b.StartDate || null, b.EventType || 'Academic']
  );
  res.json({ Id: row.id, Title: row.title, Description: row.description, StartDate: String(row.start_date).slice(0, 10), EventType: row.event_type });
});

router.delete('/api/v1/cms/event/:id', requireAuth, requireStaff, async (req, res) => {
  await query(`DELETE FROM campus_events WHERE id = $1 AND campus_id = $2`, [req.params.id, req.auth.CampusId]);
  res.json({ success: true });
});

registerCrud('/api/v1/cms/news', 'CmsNewsItem');
registerCrud('/api/v1/cms/gallery', 'CmsGalleryAlbum');
registerCrud('/api/v1/tasks', 'CampusTask');
registerCrud('/api/v1/activity-master', 'EngagementActivity');

module.exports = router;
