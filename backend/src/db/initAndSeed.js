const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { pool, query } = require('./pool');
const config = require('../config/env');

const IDS = {
  ORG_ID: '00000000-0000-0000-0000-000000000001',
  CAMPUS_1: '00000000-0000-0000-0000-000000000001',
  CAMPUS_2: '00000000-0000-0000-0000-000000000005',
  AY_1: '00000000-0000-0000-0000-000000000001',
  ROLE_ADMIN: '00000000-0000-0000-0000-000000000001',
  USER_ADMIN: '00000000-0000-0000-0000-000000000002',
  EMP_ADMIN: '00000000-0000-0000-0000-000000000001',
  EMP_2: '00000000-0000-0000-0000-000000000003',
  EMP_3: '00000000-0000-0000-0000-00000000000e',
  DEPT_IT: '00000000-0000-0000-0000-000000000001',
  DESIG_TGT: '00000000-0000-0000-0000-000000000002'
};

function loadAcls() {
  try {
    const probePath = path.resolve(__dirname, '../../../../Classegy_REA/analysis/live_api_probe.json');
    if (fs.existsSync(probePath)) {
      const probe = JSON.parse(fs.readFileSync(probePath, 'utf8'));
      if (Array.isArray(probe.curUser?.ACLs) && probe.curUser.ACLs.length > 0) {
        return probe.curUser.ACLs;
      }
    }
  } catch {}
  return [
    'access_ai_report_engine', 'access_chategy', 'manage_admission_enquiries',
    'view_admission_enquiries', 'manage_admission_stages', 'view_admission_stages',
    'manage_crm_leads', 'view_crm_leads', 'manage_crm_settings', 'view_crm_settings',
    'student_fee_collection', 'student_admission', 'view_student_list', 'manage_campuses'
  ];
}

async function initDatabase() {
  const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await pool.query(schemaSql);

  const existing = await query('SELECT id FROM organizations WHERE id = $1', [IDS.ORG_ID]);
  if (existing.rows.length > 0) {
    console.log('[DB] Schema verified & already seeded.');
    return;
  }

  console.log('[DB] Seeding initial Classegy Own campus dataset...');
  const acls = loadAcls();
  const adminHash = await bcrypt.hash('admin123', 10);

  await query(
    `INSERT INTO organizations (id, code, name, logo) VALUES ($1, $2, $3, $4)`,
    [IDS.ORG_ID, 'DPS', 'Classegy Own Campus (DPS)', '/app/images/logo/logo.png']
  );

  await query(
    `INSERT INTO campuses (id, organization_id, code, name, campus_type, logo, is_default)
     VALUES ($1, $2, 'DPSLC01', 'Demo Public School, Narayan Vihar', 0, '/app/images/logo/logo.png', true),
            ($3, $2, 'AJMER', 'Ajmer Campus', 0, '/app/images/logo/logo.png', false)`,
    [IDS.CAMPUS_1, IDS.ORG_ID, IDS.CAMPUS_2]
  );

  await query(
    `INSERT INTO academic_years (id, campus_id, name, start_date, end_date, is_current, is_active)
     VALUES ($1, $2, '2026-2027', '2026-04-01', '2027-03-31', true, true)`,
    [IDS.AY_1, IDS.CAMPUS_1]
  );

  await query(
    `INSERT INTO roles (id, campus_id, name, description, acls, is_system)
     VALUES ($1, $2, 'Super Admin', 'Full access across all modules', $3::jsonb, true)`,
    [IDS.ROLE_ADMIN, IDS.CAMPUS_1, JSON.stringify(acls)]
  );

  await query(
    `INSERT INTO app_users (id, organization_id, default_campus_id, username, password_hash, full_name, email, mobile, user_type, is_super_admin, has_multi_campus_access, has_dual_persona)
     VALUES ($1, $2, $3, 'admin', $4, 'Dinesh Kumar Sharma', 'admin@classegy.local', '9876543210', 'Staff', true, true, true)`,
    [IDS.USER_ADMIN, IDS.ORG_ID, IDS.CAMPUS_1, adminHash]
  );

  await query(
    `INSERT INTO user_roles (user_id, role_id, campus_id) VALUES ($1, $2, $3), ($1, $2, $4)`,
    [IDS.USER_ADMIN, IDS.ROLE_ADMIN, IDS.CAMPUS_1, IDS.CAMPUS_2]
  );

  await query(
    `INSERT INTO departments (id, campus_id, name, code) VALUES ($1, $2, 'IT Department', 'IT'), (gen_random_uuid(), $2, 'Admissions & Counselling', 'ADM'), (gen_random_uuid(), $2, 'Science & Academics', 'SCI')`,
    [IDS.DEPT_IT, IDS.CAMPUS_1]
  );

  await query(
    `INSERT INTO designations (id, campus_id, name, code) VALUES ($1, $2, 'Trained Graduate Teachers', 'TGT'), (gen_random_uuid(), $2, 'Admission Counsellor', 'COUNS')`,
    [IDS.DESIG_TGT, IDS.CAMPUS_1]
  );

  await query(
    `INSERT INTO employees (id, campus_id, user_id, employee_code, first_name, middle_name, last_name, email, mobile, date_of_joining, staff_category, department_id, designation_id)
     VALUES ($1, $2, $3, 'EMP001', 'Dinesh', 'Kumar', 'Sharma', 'admin@classegy.local', '9876543210', '06/04/2026', 'NonTeaching', $4, $5),
            ($6, $2, NULL, 'DPS/26/04/0002', 'Ramesh', '', 'Verma', 'ramesh@classegy.local', '9811223344', '10/04/2026', 'Teaching', $4, $5),
            ($7, $2, NULL, 'DPS/26/08/0008', 'Rubika', 'Kumari', 'Liyakat', 'rubika@classegy.local', '9822334455', '15/05/2026', 'Teaching', $4, $5)`,
    [IDS.EMP_ADMIN, IDS.CAMPUS_1, IDS.USER_ADMIN, IDS.DEPT_IT, IDS.DESIG_TGT, IDS.EMP_2, IDS.EMP_3]
  );

  // Courses & Batches
  const courseList = [
    ['00000000-0000-0000-0000-000000000014', 'Play Group', 'PG', 1],
    ['00000000-0000-0000-0000-000000000001', 'NURSERY', '1', 2],
    ['00000000-0000-0000-0000-000000000002', 'KG-I', '2', 3],
    ['00000000-0000-0000-0000-000000000003', 'KG-II', '3', 4],
    ['00000000-0000-0000-0000-000000000004', 'I', '4', 5],
    ['00000000-0000-0000-0000-000000000005', 'II', '5', 6],
    ['00000000-0000-0000-0000-000000000006', 'III', '6', 7],
    ['00000000-0000-0000-0000-000000000007', 'IV', '7', 8],
    ['00000000-0000-0000-0000-000000000008', 'V', '8', 9],
    ['00000000-0000-0000-0000-000000000009', 'VI', '9', 10],
    ['00000000-0000-0000-0000-00000000000a', 'VII', '10', 11],
    ['00000000-0000-0000-0000-00000000000b', 'VIII', '11', 12],
    ['00000000-0000-0000-0000-00000000000c', 'IX', '12', 13],
    ['00000000-0000-0000-0000-00000000000d', 'X', '13', 14],
    ['00000000-0000-0000-0000-000000000010', 'XI', 'XI', 15],
    ['00000000-0000-0000-0000-000000000011', 'XII', 'XII', 16]
  ];
  const batchIds = [];
  for (const [cid, cname, ccode, seq] of courseList) {
    await query(
      `INSERT INTO courses (id, campus_id, name, code, sequence_order) VALUES ($1, $2, $3, $4, $5)`,
      [cid, IDS.CAMPUS_1, cname, ccode, seq]
    );
    const bRes = await query(
      `INSERT INTO batches (campus_id, academic_year_id, course_id, name, code, section) VALUES ($1, $2, $3, $4, $5, 'A') RETURNING id`,
      [IDS.CAMPUS_1, IDS.AY_1, cid, `${cname} - Section A`, `${ccode}-A`]
    );
    batchIds.push({ courseId: cid, courseName: cname, batchId: bRes.rows[0].id });
  }

  for (const [sname, scode] of [['Mathematics', 'MATH'], ['Physics', 'PHY'], ['Chemistry', 'CHEM'], ['English', 'ENG'], ['Computer Science', 'CS']]) {
    await query(`INSERT INTO subjects (campus_id, name, code) VALUES ($1, $2, $3)`, [IDS.CAMPUS_1, sname, scode]);
  }

  // Fee Categories & Ledgers
  const fcTuition = (await query(`INSERT INTO fee_categories (campus_id, name, code) VALUES ($1, 'Tuition Fee', 'TUI') RETURNING id`, [IDS.CAMPUS_1])).rows[0].id;
  const fcExam = (await query(`INSERT INTO fee_categories (campus_id, name, code) VALUES ($1, 'Examination Fee', 'EXM') RETURNING id`, [IDS.CAMPUS_1])).rows[0].id;

  await query(
    `INSERT INTO ledgers (campus_id, name, group_name, code, opening_balance, current_balance)
     VALUES ($1, 'Cash In Hand', 'Current Assets', 'CASH-01', 25000, 48500),
            ($1, 'HDFC School Collection A/c', 'Bank Accounts', 'BANK-01', 150000, 325000),
            ($1, 'Tuition Fee Income', 'Direct Incomes', 'INC-TUI', 0, 185000)`,
    [IDS.CAMPUS_1]
  );

  // Sample Students + Fee Installments + Payments
  const sampleStudents = [
    ['DPS/2026/001', 'Aarav', 'Sharma', 'Male', 'Rajesh Sharma', '9810011223', batchIds[2]],
    ['DPS/2026/002', 'Ananya', 'Verma', 'Female', 'Suresh Verma', '9810011224', batchIds[4]],
    ['DPS/2026/003', 'Vivaan', 'Gupta', 'Male', 'Manoj Gupta', '9810011225', batchIds[12]],
    ['DPS/2026/004', 'Diya', 'Patel', 'Female', 'Kiran Patel', '9810011226', batchIds[13]]
  ];
  for (let i = 0; i < sampleStudents.length; i++) {
    const [eno, fn, ln, gen, father, mob, bInfo] = sampleStudents[i];
    const stRes = await query(
      `INSERT INTO students (campus_id, academic_year_id, course_id, batch_id, enrollment_no, roll_no, first_name, last_name, gender, father_name, mobile, father_mobile, email)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11, $12) RETURNING id`,
      [IDS.CAMPUS_1, IDS.AY_1, bInfo.courseId, bInfo.batchId, eno, String(i + 1), fn, ln, gen, father, mob, `${fn.toLowerCase()}@student.local`]
    );
    const sid = stRes.rows[0].id;
    await query(
      `INSERT INTO fee_installments (campus_id, student_id, fee_category_id, installment_name, amount, paid_amount, due_date, status)
       VALUES ($1, $2, $3, 'Q1 Tuition Fee', 18000, 18000, '2026-04-15', 'Paid'),
              ($1, $2, $3, 'Q2 Tuition Fee', 18000, 0, '2026-07-15', 'Due'),
              ($1, $2, $4, 'Annual Exam Fee', 2500, 0, '2026-12-10', 'Due')`,
      [IDS.CAMPUS_1, sid, fcTuition, fcExam]
    );
    await query(
      `INSERT INTO payments (campus_id, student_id, reference_no, payment_mode, amount, status, remarks)
       VALUES ($1, $2, $3, 'Online', 18000, 'Completed', 'Q1 Fee Collected')`,
      [IDS.CAMPUS_1, sid, `RCP-2026-100${i + 1}`]
    );
  }

  // CRM Admission Stages (exact 7 stages)
  const stages = [
    ['00000000-0000-0000-0000-000000000001', 'New Lead', 1, '#3B82F6', 24, true, false, false],
    ['00000000-0000-0000-0000-000000000002', 'Contacted', 2, '#8B5CF6', 48, false, false, false],
    ['00000000-0000-0000-0000-000000000003', 'Campus Visit / Interaction', 3, '#EC4899', 72, false, false, false],
    ['00000000-0000-0000-0000-000000000004', 'Assessment / Review', 4, '#F59E0B', 48, false, false, false],
    ['00000000-0000-0000-0000-000000000005', 'Offer Extended', 5, '#10B981', 72, false, false, false],
    ['00000000-0000-0000-0000-000000000006', 'Enrolled', 6, '#059669', 168, false, true, false],
    ['00000000-0000-0000-0000-000000000007', 'Lost', 7, '#EF4444', 168, false, false, true]
  ];
  for (const s of stages) {
    await query(
      `INSERT INTO crm_admission_stages (id, campus_id, name, sequence_order, color_code, sla_hours, is_default, is_terminal_won, is_terminal_lost)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [s[0], IDS.CAMPUS_1, s[1], s[2], s[3], s[4], s[5], s[6], s[7]]
    );
  }

  // CRM Configs & Agents & Webhook Config
  for (const [ctype, cname] of [
    ['LeadSource', 'Walk-In'], ['LeadSource', 'Website'], ['LeadSource', 'Meta Ads'],
    ['LeadSource', 'Google Ads'], ['LeadSource', 'Shiksha'], ['LeadSource', 'Justdial'],
    ['LossReason', 'Fee Too High'], ['LossReason', 'Distance / Transport'], ['LossReason', 'Joined Elsewhere']
  ]) {
    await query(`INSERT INTO crm_configs (campus_id, config_type, name) VALUES ($1, $2, $3)`, [IDS.CAMPUS_1, ctype, cname]);
  }

  await query(
    `INSERT INTO crm_enquiry_agents (id, campus_id, employee_id, name, employee_code, is_caller, is_counsellor)
     VALUES ($1, $2, $3, 'Dinesh Kumar Sharma', 'EMP001', true, true),
            ($4, $2, $5, 'Ramesh Verma', 'DPS/26/04/0002', true, true),
            ($6, $2, $7, 'Rubika Kumari Liyakat', 'DPS/26/08/0008', true, false)`,
    ['00000000-0000-0000-0000-000000000001', IDS.CAMPUS_1, IDS.EMP_ADMIN,
     '00000000-0000-0000-0000-000000000002', IDS.EMP_2,
     '00000000-0000-0000-0000-000000000003', IDS.EMP_3]
  );

  await query(
    `INSERT INTO crm_webhook_configs (campus_id, api_key, is_auto_assignment_enabled, assignment_strategy, default_stage_id)
     VALUES ($1, $2, true, 'RoundRobin', $3)`,
    [IDS.CAMPUS_1, config.crmWebhookApiKey, stages[0][0]]
  );

  // Seed CRM Enquiries + Follow-ups
  const enqSeed = [
    ['ENQ-2026-001', 'Ananya Roy', '9871100001', 'ananya.roy@example.com', '00000000-0000-0000-0000-000000000002', 'KG-I', stages[1][0], 'Meta Ads', 'Hot'],
    ['ENQ-2026-002', 'Raghav Sharma', '9871100002', 'raghav.s@example.com', '00000000-0000-0000-0000-000000000002', 'KG-I', stages[0][0], 'Website', 'Hot'],
    ['ENQ-2026-003', 'Sachin Sharma', '9871100003', 'sachin.s@example.com', '00000000-0000-0000-0000-000000000010', 'XI', stages[4][0], 'Google Ads', 'Hot'],
    ['ENQ-2026-004', 'Kavya Nair', '9871100004', 'kavya.n@example.com', '00000000-0000-0000-0000-000000000004', 'I', stages[2][0], 'Walk-In', 'Warm'],
    ['ENQ-2026-005', 'Rohan Mehta', '9871100005', 'rohan.m@example.com', '00000000-0000-0000-0000-00000000000c', 'IX', stages[3][0], 'Shiksha', 'Warm'],
    ['ENQ-2026-006', 'Sneha Patil', '9871100006', 'sneha.p@example.com', '00000000-0000-0000-0000-00000000000d', 'X', stages[0][0], 'Justdial', 'Cold'],
    ['ENQ-2026-007', 'Arjun Rao', '9871100007', 'arjun.r@example.com', '00000000-0000-0000-0000-000000000011', 'XII', stages[5][0], 'Website', 'Hot'],
    ['ENQ-2026-008', 'Meera Joshi', '9871100008', 'meera.j@example.com', '00000000-0000-0000-0000-000000000001', 'NURSERY', stages[6][0], 'Walk-In', 'Cold']
  ];
  for (const e of enqSeed) {
    const er = await query(
      `INSERT INTO crm_enquiries (campus_id, academic_year_id, enquiry_no, student_name, mobile, email, course_id, course_name, stage_id, counsellor_id, caller_id, source, lead_priority, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10, $11, $12, $13) RETURNING id`,
      [IDS.CAMPUS_1, IDS.AY_1, e[0], e[1], e[2], e[3], e[4], e[5], e[6], '00000000-0000-0000-0000-000000000001', e[7], e[8], e[6] === stages[5][0] ? 'Won' : e[6] === stages[6][0] ? 'Lost' : 'Open']
    );
    await query(
      `INSERT INTO crm_enquiry_followups (campus_id, enquiry_id, activity_type, channel, description, next_followup_date)
       VALUES ($1, $2, 'FollowUpAdded', 'WhatsApp', $3, NOW() + INTERVAL '1 day')`,
      [IDS.CAMPUS_1, er.rows[0].id, `Initial counselling follow-up completed for ${e[1]} (${e[5]})`]
    );
  }

  // LMS, Online Assessment, Transport, Notifications, WhatsApp Templates
  await query(
    `INSERT INTO lms_courses (campus_id, title, description, course_id) VALUES ($1, 'Mathematics Foundation - Grade X', 'Complete NCERT & Olympiad prep', '00000000-0000-0000-0000-00000000000d')`,
    [IDS.CAMPUS_1]
  );
  await query(
    `INSERT INTO online_assessments (campus_id, title, description, duration_minutes, total_marks) VALUES ($1, 'Scholarship Entrance Test 2026', 'Mathematics, Science & Reasoning', 60, 100)`,
    [IDS.CAMPUS_1]
  );
  const vRes = await query(
    `INSERT INTO transport_vehicles (campus_id, name, registration_no, driver_name, driver_mobile) VALUES ($1, 'Bus 01 - Route North', 'RJ14-PB-2026', 'Mahesh Yadav', '9829011223') RETURNING id`,
    [IDS.CAMPUS_1]
  );
  await query(
    `INSERT INTO transport_trips (campus_id, vehicle_id, route_name, trip_type, status) VALUES ($1, $2, 'Narayan Vihar Express', 'Pickup', 'Active')`,
    [IDS.CAMPUS_1, vRes.rows[0].id]
  );
  await query(
    `INSERT INTO app_notifications (campus_id, user_id, title, body, category) VALUES ($1, $2, 'Self-Hosted Classegy Live', 'Running locally on PostgreSQL 18, Groq AI, Cloudflare R2, Firebase RTDB, Razorpay & WhatsApp.', 'Announcement')`,
    [IDS.CAMPUS_1, IDS.USER_ADMIN]
  );
  await query(
    `INSERT INTO whatsapp_templates (campus_id, name, event, body_text)
     VALUES ($1, 'admission_welcome', 'AdmissionEnquiryAdded', 'Hello {{1}}, thank you for enquiring about admission at {{2}}.'),
            ($1, 'fee_reminder', 'DueFeeNotification', 'Dear Parent, fee installment of INR {{1}} is due on {{2}}.')`,
    [IDS.CAMPUS_1]
  );

  // Settings
  const settingsMap = {
    AdmissionEnquirySettings: {
      MaskContactNumbersForTelecallers: false,
      IsVerifyMobileNumber: false,
      IsApplicationFeeRequired: true,
      DefaultApplicationFee: 500,
      DefaultSeatLockAmount: 25000,
      OfferValidityDays: 7
    },
    RazorPayPaymentProviderSettings: {
      Key: config.razorpay.keyId,
      Secret: config.razorpay.keySecret,
      WebhookSecret: config.razorpay.webhookSecret,
      MerchantName: config.razorpay.merchantName,
      ThemeColor: '#146fe6'
    },
    WhatsAppSettings: {
      BusinessAccountId: config.whatsapp.wabaId,
      BusinessPhoneNumberId: config.whatsapp.phoneNumberId,
      AccessToken: config.whatsapp.accessToken,
      VerifyToken: config.whatsapp.verifyToken,
      Version: config.whatsapp.apiVersion
    },
    EmailNotificationSettings: {
      IsFeeReceiptEmailEnabled: true,
      IsRefundDisbursalEmailEnabled: true,
      IsUserAccountCreatedEmailEnabled: true,
      IsPasswordChangedEmailEnabled: true,
      IsUserNameChangedEmailEnabled: true
    },
    FeeSettings: {
      IsCashPaymentAllowed: true,
      IsOnlinePaymentAllowed: true,
      IsCardPaymentAllowed: true,
      IsUPIPaymentAllowed: true,
      IsPartialPaymentAllowed: true
    }
  };
  for (const [sname, sdata] of Object.entries(settingsMap)) {
    await query(
      `INSERT INTO app_settings (campus_id, setting_name, data) VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (campus_id, setting_name) DO UPDATE SET data = EXCLUDED.data`,
      [IDS.CAMPUS_1, sname, JSON.stringify(sdata)]
    );
  }

  console.log('[DB] Seed complete!');
}

module.exports = { IDS, initDatabase, loadAcls };

if (require.main === module) {
  initDatabase()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[DB Init Error]', err);
      process.exit(1);
    });
}
