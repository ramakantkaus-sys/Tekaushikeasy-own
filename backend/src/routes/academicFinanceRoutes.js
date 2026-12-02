const express = require('express');
const { query, queryOne, withTransaction } = require('../db/pool');
const { requireAuth, requireStaff, requireSelfOrStaff } = require('../middleware/auth');
const { webhookLimiter } = require('../middleware/rateLimit');
const { escapeXml } = require('../utils/security');
const config = require('../config/env');
const razorpayService = require('../integrations/razorpayService');
const emailService = require('../integrations/emailService');

const router = express.Router();

// -----------------------------------------------------------------------------
// COURSES, BATCHES, SUBJECTS (Exact Swagger paths & schemas!)
// -----------------------------------------------------------------------------
router.post('/api/v1/course/list', requireAuth, async (req, res) => {
  const rows = await query(`SELECT * FROM courses WHERE campus_id = $1 ORDER BY sequence_order`, [req.auth.CampusId]);
  res.json(rows.rows.map((c, idx) => ({
    Id: c.id,
    Uid: idx + 1,
    Order: c.sequence_order,
    Code: c.code,
    Name: c.name,
    IsPublished: c.is_active,
    Duration: 12,
    Description: c.description || '',
    CourseFees: [],
    Batches: []
  })));
});

router.get('/api/v1/course/export', requireAuth, async (req, res) => {
  const rows = await query(`SELECT code, name, sequence_order, description, is_active FROM courses WHERE campus_id = $1 ORDER BY sequence_order`, [req.auth.CampusId]);
  const csv = ['Code,Name,Order,Description,Active', ...rows.rows.map(c => `"${c.code}","${c.name}",${c.sequence_order},"${(c.description || '').replace(/"/g, '""')}",${c.is_active}`)].join('\n');
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="teckausigy_courses.csv"');
  res.send(csv);
});

router.get('/api/v1/course/:id', requireAuth, async (req, res) => {
  const c = await queryOne(`SELECT * FROM courses WHERE id = $1 AND campus_id = $2`, [req.params.id, req.auth.CampusId]).catch(() => null);
  if (!c) return res.status(404).json({ message: 'Course not found' });
  res.json({ Id: c.id, Name: c.name, Code: c.code, Order: c.sequence_order, IsPublished: c.is_active, Description: c.description });
});

router.post('/api/v1/course', requireAuth, requireStaff, async (req, res) => {
  const b = req.body || {};
  const row = await queryOne(
    `INSERT INTO courses (campus_id, name, code, sequence_order, description) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [req.auth.CampusId, b.Name || 'New Course', b.Code || 'NEW', b.Order || b.SequenceOrder || 99, b.Description || '']
  );
  res.json({ Id: row.id, Name: row.name, Code: row.code });
});

router.put('/api/v1/course', requireAuth, requireStaff, async (req, res) => {
  const b = req.body || {};
  const row = await queryOne(
    `UPDATE courses SET name = COALESCE($2, name), code = COALESCE($3, code), description = COALESCE($4, description) WHERE id = $1 AND campus_id = $5 RETURNING *`,
    [b.Id, b.Name, b.Code, b.Description, req.auth.CampusId]
  );
  if (!row) return res.status(404).json({ message: 'Course not found in campus' });
  res.json(row);
});

router.delete('/api/v1/course/:id', requireAuth, requireStaff, async (req, res) => {
  await query(`DELETE FROM courses WHERE id = $1 AND campus_id = $2`, [req.params.id, req.auth.CampusId]);
  res.json({ success: true });
});

router.post('/api/v1/batch/search', requireAuth, async (req, res) => {
  const rows = await query(
    `SELECT b.*, c.name AS course_name, ay.name AS ay_name
     FROM batches b
     LEFT JOIN courses c ON c.id = b.course_id
     LEFT JOIN academic_years ay ON ay.id = b.academic_year_id
     WHERE b.campus_id = $1 ORDER BY c.sequence_order, b.name`,
    [req.auth.CampusId]
  );
  res.json(rows.rows.map(b => ({
    BatchId: b.id,
    Id: b.id,
    Name: b.name,
    Code: b.code,
    Course: b.course_name,
    CourseId: b.course_id,
    AcademicYear: b.ay_name || '2026-2027',
    AcademicYearId: b.academic_year_id,
    IsActive: b.is_active,
    Capacity: b.capacity,
    Sections: [{ Id: b.id, Name: b.section || 'A' }]
  })));
});

router.get('/api/v1/batch', requireAuth, async (req, res) => {
  const rows = await query(`SELECT b.*, c.name AS course_name FROM batches b LEFT JOIN courses c ON c.id = b.course_id WHERE b.campus_id = $1 ORDER BY b.name`, [req.auth.CampusId]);
  res.json(rows.rows.map(b => ({ Id: b.id, BatchId: b.id, Name: b.name, Code: b.code, Section: b.section, CourseId: b.course_id, Course: b.course_name, Capacity: b.capacity })));
});

router.get('/api/v1/subject', requireAuth, async (req, res) => {
  const rows = await query(`SELECT * FROM subjects WHERE campus_id = $1 ORDER BY name`, [req.auth.CampusId]);
  res.json(rows.rows.map(s => ({ Id: s.id, Name: s.name, Code: s.code, IsElective: s.is_elective })));
});

// -----------------------------------------------------------------------------
// STUDENTS & ATTENDANCE
// -----------------------------------------------------------------------------
async function fetchStudents(campusId, kw = '') {
  const params = [campusId];
  let where = `s.campus_id = $1`;
  if (kw) {
    params.push(`%${kw}%`);
    where += ` AND (s.first_name ILIKE $2 OR s.last_name ILIKE $2 OR s.enrollment_no ILIKE $2 OR s.mobile ILIKE $2)`;
  }
  const rows = await query(
    `SELECT s.*, c.name AS course_name, b.name AS batch_name, b.section
     FROM students s
     LEFT JOIN courses c ON c.id = s.course_id
     LEFT JOIN batches b ON b.id = s.batch_id
     WHERE ${where} ORDER BY s.created_at DESC LIMIT 200`,
    params
  );
  return rows.rows;
}

router.post('/api/v1/student/search', requireAuth, requireStaff, async (req, res) => {
  const kw = (req.body?.FreeText || req.body?.SearchText || req.body?.Keyword || '').trim();
  const rows = await fetchStudents(req.auth.CampusId, kw);
  const items = rows.map((s, idx) => ({
    Id: s.id,
    Uid: idx + 1,
    StudentId: s.id,
    StudentEnrollmentId: s.id,
    EnrollmentNo: s.enrollment_no,
    RollNo: Number(s.roll_no) || idx + 1,
    FirstName: s.first_name,
    MiddleName: s.middle_name || '',
    LastName: s.last_name || '',
    Name: `${s.first_name} ${s.last_name || ''}`.trim(),
    Gender: s.gender,
    FatherName: s.father_name,
    Mobile: s.mobile,
    Email: s.email,
    CourseId: s.course_id,
    CourseName: s.course_name,
    Course: s.course_name,
    BatchId: s.batch_id,
    BatchName: s.batch_name,
    Batch: s.batch_name,
    Section: s.section || 'A',
    BatchSection: `${s.batch_name || ''} (${s.section || 'A'})`,
    Status: s.status,
    IsActive: true
  }));
  res.json({ Items: items, TotalRecords: items.length, PageNumber: 1, TotalPages: 1 });
});

router.post('/api/v1/student/search-thin', requireAuth, requireStaff, async (req, res) => {
  const kw = (req.body?.FreeText || req.body?.SearchText || req.body?.Keyword || '').trim();
  const rows = await fetchStudents(req.auth.CampusId, kw);
  res.json(rows.map((s, idx) => ({
    Uid: idx + 1,
    Id: s.id,
    StudentEnrollmentId: s.id,
    EnrollmentNo: s.enrollment_no,
    Name: `${s.first_name} ${s.last_name || ''}`.trim(),
    BatchId: s.batch_id,
    Batch: s.batch_name,
    Section: s.section || 'A',
    Course: s.course_name,
    FatherName: s.father_name,
    BatchSection: `${s.batch_name || ''} - ${s.section || 'A'}`,
    RollNo: Number(s.roll_no) || idx + 1,
    IsActive: true
  })));
});

router.get('/api/v1/student/quick-search', requireAuth, requireStaff, async (req, res) => {
  const kw = (req.query.q || req.query.search || '').trim();
  const rows = await fetchStudents(req.auth.CampusId, kw);
  res.json(rows.map(s => ({
    Id: s.id, StudentEnrollmentId: s.id, EnrollmentNo: s.enrollment_no,
    Name: `${s.first_name} ${s.last_name || ''}`.trim(), Course: s.course_name, Batch: s.batch_name
  })));
});

router.get(['/api/v1/student/:studentEnrollmentId', '/api/v1/student/:studentEnrollmentId/info', '/api/v1/student/:studentEnrollmentId/basic-info', '/api/v1/student/:studentEnrollmentId/basic-info-minimal'], requireAuth, requireSelfOrStaff('studentEnrollmentId'), async (req, res) => {
  const s = await queryOne(
    `SELECT s.*, c.name AS course_name, b.name AS batch_name, b.section
     FROM students s LEFT JOIN courses c ON c.id = s.course_id LEFT JOIN batches b ON b.id = s.batch_id WHERE s.id = $1 AND s.campus_id = $2`,
    [req.params.studentEnrollmentId, req.auth.CampusId]
  ).catch(() => null);
  if (!s) return res.status(404).json({ message: 'Student not found' });
  res.json({
    Id: s.id, StudentId: s.id, StudentEnrollmentId: s.id, EnrollmentNo: s.enrollment_no,
    FirstName: s.first_name, MiddleName: s.middle_name || '', LastName: s.last_name || '',
    Name: `${s.first_name} ${s.last_name || ''}`.trim(), Gender: s.gender,
    DateOfBirth: s.date_of_birth, DateOfAdmission: s.admission_date, DateOfJoining: s.admission_date,
    FatherName: s.father_name, FatherMobile: s.father_mobile || s.mobile, MotherName: s.mother_name,
    Mobile: s.mobile, Email: s.email, CourseId: s.course_id, CourseName: s.course_name,
    BatchId: s.batch_id, BatchName: s.batch_name, SectionName: s.section || 'A', Status: s.status
  });
});

router.post('/api/v1/attendance/student/daily-attendance', requireAuth, requireStaff, async (req, res) => {
  const records = Array.isArray(req.body?.Records) ? req.body.Records : [req.body];
  const date = req.body?.Date || new Date().toISOString().slice(0, 10);
  for (const r of records) {
    if (!r?.StudentId) continue;
    await query(
      `INSERT INTO student_attendance (campus_id, batch_id, student_id, attendance_date, status, remarks)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (student_id, attendance_date) DO UPDATE SET status = EXCLUDED.status`,
      [req.auth.CampusId, r.BatchId || null, r.StudentId, date, r.Status || 'Present', r.Remarks || null]
    );
  }
  res.json({ success: true });
});

// -----------------------------------------------------------------------------
// FEES, PAYMENTS, RAZORPAY GATEWAY & ACCOUNTING
// -----------------------------------------------------------------------------
router.get('/api/v1/fee-category', requireAuth, async (req, res) => {
  const rows = await query(`SELECT * FROM fee_categories WHERE campus_id = $1`, [req.auth.CampusId]);
  res.json(rows.rows.map(f => ({ Id: f.id, Name: f.name, Code: f.code, IsRefundable: f.is_refundable })));
});

router.get('/api/v1/fee/summary', requireAuth, async (req, res) => {
  const row = await queryOne(`SELECT data FROM app_settings WHERE setting_name = 'FeeSettings' AND campus_id = $1`, [req.auth.CampusId]);
  res.json({ Settings: row?.data || { IsCashPaymentAllowed: true, IsOnlinePaymentAllowed: true }, FiscalLockDate: null, RecentLocks: [] });
});

router.get('/api/v1/fee/installment/student/:studentId/summary', requireAuth, requireSelfOrStaff('studentId'), async (req, res) => {
  const rows = await query(
    `SELECT i.*, c.name AS category_name FROM fee_installments i LEFT JOIN fee_categories c ON c.id = i.fee_category_id WHERE i.student_id = $1 AND i.campus_id = $2 ORDER BY i.due_date`,
    [req.params.studentId, req.auth.CampusId]
  );
  let total = 0, waived = 0, paid = 0, fine = 0;
  const dueList = [], history = [];
  for (const r of rows.rows) {
    total += Number(r.amount);
    waived += Number(r.waiver_amount);
    paid += Number(r.paid_amount);
    fine += Number(r.fine_amount);
    const vm = {
      Id: r.id, FeeInstallmentId: r.id, CategoryName: r.category_name, FeeCategoryName: r.category_name,
      InstallmentName: r.installment_name, InstallmentAmount: Number(r.amount), WaiverAmount: Number(r.waiver_amount),
      PayableAmount: Number(r.amount) - Number(r.waiver_amount) - Number(r.paid_amount),
      PaidAmount: Number(r.paid_amount), DueDate: r.due_date, Status: r.status
    };
    if (r.status === 'Paid') history.push(vm);
    else dueList.push(vm);
  }
  res.json({
    CampusId: req.auth.CampusId, StudentId: req.params.studentId,
    TotalAmount: total, AmountWaivedOff: waived, AmountPayable: total - waived,
    LateFeeCollected: fine, AmountPaid: paid, AmountDue: Math.max(0, total - waived - paid),
    PreviousDue: 0, TotalDue: Math.max(0, total - waived - paid),
    CurrentDueInstallments: dueList, PreviousDueInstallments: [], InstallmentHistory: history, InstallmentTerminated: []
  });
});

router.post('/api/v1/fee/payment-history', requireAuth, requireStaff, async (req, res) => {
  const rows = await query(
    `SELECT p.*, s.first_name, s.last_name, s.enrollment_no, s.father_name
     FROM payments p LEFT JOIN students s ON s.id = p.student_id WHERE p.campus_id = $1 ORDER BY p.payment_date DESC LIMIT 100`,
    [req.auth.CampusId]
  );
  res.json(rows.rows.map(p => ({
    CampusId: p.campus_id, PaymentId: p.id, StudentEnrollmentId: p.student_id,
    EnrollmentNo: p.enrollment_no || '', FirstName: p.first_name || '', LastName: p.last_name || '',
    FullName: `${p.first_name || ''} ${p.last_name || ''}`.trim(), FatherName: p.father_name || '',
    Amount: Number(p.amount), Fine: Number(p.fine), Status: p.status,
    ReferenceNo: p.reference_no, TransactionId: p.transaction_id, PaymentDate: p.payment_date, Mode: p.payment_mode, Remarks: p.remarks
  })));
});

router.get('/api/v1/payment-gateway-config/providers', requireAuth, (req, res) => {
  res.json([
    {
      Order: 10, UniqueIdentifier: 'razorpay', ProviderName: 'Razorpay', Icon: 'lucideCreditCard', IsActive: true,
      SettingTypeName: 'RazorPayPaymentProviderSettings',
      SettingTypeFullName: 'Teckausigy.Plugins.PaymentProviders.RazorPay.RazorPayPaymentProviderSettings',
      WebhookUrl: `/api/v1/webhook/${req.auth.CampusId}/razorpay`
    }
  ]);
});

router.get('/api/v1/payment-gateway-config/active-providers', requireAuth, (req, res) => {
  res.json([{ Order: 10, UniqueIdentifier: 'razorpay', ProviderName: 'Razorpay', Icon: 'lucideCreditCard' }]);
});

router.post('/api/v1/online-payment/initiate', requireAuth, async (req, res) => {
  try {
    const b = req.body || {};
    let payableAmount = Number(b.Amount || 0);
    if (b.InstallmentId) {
      const inst = await queryOne(`SELECT * FROM fee_installments WHERE id = $1 AND campus_id = $2`, [b.InstallmentId, req.auth.CampusId]);
      if (!inst) return res.status(404).json({ message: 'Fee installment not found' });
      payableAmount = Math.max(1, Number(inst.amount) - Number(inst.waiver_amount) - Number(inst.paid_amount));
    }
    if (!Number.isFinite(payableAmount) || payableAmount <= 0) payableAmount = 100;

    const studentId = Number(req.auth.UserType) === 1 ? (b.StudentEnrollmentId || null) : (req.auth.StudentEnrollmentId || null);
    const receipt = `PAY-${Date.now()}`;
    const order = await razorpayService.createOrder({ amountInr: payableAmount, receipt, notes: { studentId: studentId || '', installmentId: b.InstallmentId || '' } });
    const p = await queryOne(
      `INSERT INTO payments (campus_id, student_id, reference_no, gateway_order_id, payment_mode, amount, status, remarks)
       VALUES ($1, $2, $3, $4, 'Online', $5, 'Pending', $6) RETURNING id`,
      [req.auth.CampusId, studentId, receipt, order.id, payableAmount, b.InstallmentId ? `INST:${b.InstallmentId}` : null]
    );
    res.json({
      PaymentId: p.id, Provider: 'razorpay', OrderId: order.id,
      PublishableKey: config.razorpay.keyId, Amount: order.amount, Currency: 'INR',
      PrefillData: { name: req.auth.Name }
    });
  } catch (err) {
    res.status(500).json({ message: 'Payment initiation failed' });
  }
});

router.post('/api/v1/online-payment/verify', requireAuth, async (req, res) => {
  const b = req.body || {};
  const ok = razorpayService.verifyPaymentSignature({
    orderId: b.OrderId || b.razorpay_order_id,
    paymentId: b.TransactionId || b.razorpay_payment_id,
    signature: b.Signature || b.razorpay_signature
  });
  if (!ok) return res.status(400).json({ IsSuccess: false, ErrorMessage: 'Invalid Razorpay signature' });

  const txResult = await withTransaction(async (client) => {
    const payRow = (await client.query(
      `UPDATE payments SET status = 'Completed', transaction_id = $2
       WHERE (gateway_order_id = $1 OR id::text = $3) AND campus_id = $4 AND status != 'Completed'
       RETURNING *`,
      [b.OrderId || b.razorpay_order_id || '', b.TransactionId || b.razorpay_payment_id || `TXN-${Date.now()}`, b.PaymentId || '', req.auth.CampusId]
    )).rows[0];

    if (payRow && payRow.remarks && String(payRow.remarks).startsWith('INST:')) {
      const instId = payRow.remarks.slice(5);
      await client.query(
        `UPDATE fee_installments
         SET paid_amount = paid_amount + $2,
             status = CASE WHEN paid_amount + $2 >= (amount - waiver_amount) THEN 'Paid' ELSE 'Partial' END
         WHERE id = $1 AND campus_id = $3`,
        [instId, payRow.amount, req.auth.CampusId]
      );
    }
    return payRow;
  });

  if (b.Email && txResult) {
    await emailService.sendEmail({ to: b.Email, subject: 'Fee Payment Receipt', htmlBody: `<p>Payment verified successfully (${b.TransactionId || b.OrderId}).</p>` }).catch(() => {});
  }
  res.json({ IsSuccess: true, TransactionId: b.TransactionId || b.razorpay_payment_id, GatewayOrderId: b.OrderId || b.razorpay_order_id });
});

router.post(['/api/v1/webhook/:campusId/razorpay', '/api/v1/webhook/razorpay'], webhookLimiter, async (req, res) => {
  const sig = req.headers['x-razorpay-signature'];
  if (!razorpayService.verifyWebhookSignature(req.rawBody || JSON.stringify(req.body || {}), sig)) {
    return res.status(401).json({ message: 'Invalid or missing Razorpay webhook signature' });
  }
  const orderId = req.body?.payload?.payment?.entity?.order_id;
  const paymentId = req.body?.payload?.payment?.entity?.id;
  if (orderId) {
    await withTransaction(async (client) => {
      await client.query(
        `UPDATE payments SET status = 'Completed', transaction_id = COALESCE($2, transaction_id)
         WHERE gateway_order_id = $1 AND status != 'Completed'`,
        [orderId, paymentId || null]
      );
    });
  }
  return res.json({ received: true });
});

router.get('/api/v1/ledger', requireAuth, requireStaff, async (req, res) => {
  const rows = await query(`SELECT * FROM ledgers WHERE campus_id = $1 ORDER BY name`, [req.auth.CampusId]);
  res.json(rows.rows.map(l => ({
    Id: l.id, Name: l.name, GroupName: l.group_name, Code: l.code,
    OpeningBalance: Number(l.opening_balance), CurrentBalance: Number(l.current_balance)
  })));
});

router.post('/api/v1/accounting-export/tally/vouchers', requireAuth, requireStaff, async (req, res) => {
  const vouchers = await query(`SELECT * FROM vouchers WHERE campus_id = $1 ORDER BY voucher_date DESC`, [req.auth.CampusId]);
  const xml = `<ENVELOPE><BODY><IMPORTDATA><REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME></REQUESTDESC><REQUESTDATA>${vouchers.rows.map(v => `<TALLYMESSAGE><VOUCHER VCHTYPE="${escapeXml(v.voucher_type)}"><VOUCHERNUMBER>${escapeXml(v.voucher_no)}</VOUCHERNUMBER><NARRATION>${escapeXml(v.narration || '')}</NARRATION></VOUCHER></TALLYMESSAGE>`).join('')}</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>`;
  res.setHeader('Content-Type', 'application/xml');
  res.send(xml);
});

module.exports = router;
