const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { pool, query } = require('./pool');
const { runMigrations } = require('./migrations');
const config = require('../config/env');

const IDS = {
  ORG_ID: '00000000-0000-0000-0000-000000000001',
  CAMPUS_1: '00000000-0000-0000-0000-000000000001',
  CAMPUS_2: '00000000-0000-0000-0000-000000000005',
  AY_1: '00000000-0000-0000-0000-000000000001',
  ROLE_ADMIN: '00000000-0000-0000-0000-000000000001',
  ROLE_TEACHER: '00000000-0000-0000-0000-000000000002',
  ROLE_PARENT: '00000000-0000-0000-0000-000000000003',
  ROLE_STUDENT: '00000000-0000-0000-0000-000000000004',
  USER_ADMIN: '00000000-0000-0000-0000-000000000002',
  USER_TEACHER: '00000000-0000-0000-0000-000000000003',
  USER_PARENT: '00000000-0000-0000-0000-000000000004',
  USER_STUDENT: '00000000-0000-0000-0000-000000000005',
  EMP_ADMIN: '00000000-0000-0000-0000-000000000001',
  EMP_2: '00000000-0000-0000-0000-000000000003',
  EMP_3: '00000000-0000-0000-0000-00000000000e',
  DEPT_IT: '00000000-0000-0000-0000-000000000001',
  DESIG_TGT: '00000000-0000-0000-0000-000000000002'
};

function loadAcls() {
  try {
    const localAcls = path.resolve(__dirname, '../../swagger/default_acls.json');
    if (fs.existsSync(localAcls)) {
      const acls = JSON.parse(fs.readFileSync(localAcls, 'utf8'));
      if (Array.isArray(acls) && acls.length > 0) return acls;
    }
  } catch {}
  return [
    'access_ai_report_engine', 'access_chategy', 'manage_admission_enquiries',
    'view_admission_enquiries', 'manage_admission_stages', 'view_admission_stages',
    'manage_crm_leads', 'view_crm_leads', 'manage_crm_settings', 'view_crm_settings',
    'student_fee_collection', 'student_admission', 'view_student_list', 'manage_campuses',
    'manage_users'
  ];
}

async function seedMultiRoleAndActivity() {
  // Ensure additional roles & users exist even on upgrades
  const teacherAcls = [
    'view_student_list', 'access_chategy', 'view_admission_enquiries',
    'mark_student_attendance', 'manage_homework', 'view_timetable', 'view_lms_courses'
  ];
  const parentAcls = [
    'access_chategy', 'view_student_attendance', 'view_fee_summary', 'view_homework', 'view_transport_live'
  ];
  const studentAcls = [
    'access_chategy', 'view_lms_courses', 'attempt_online_assessment', 'view_homework', 'view_timetable'
  ];

  await query(
    `INSERT INTO roles (id, campus_id, name, description, acls, is_system)
     VALUES ($1, $5, 'Teacher', 'Teaching staff academic access', $2::jsonb, true),
            ($3, $5, 'Parent', 'Parent portal access', $4::jsonb, true),
            ($6, $5, 'Student', 'Student LMS & portal access', $7::jsonb, true)
     ON CONFLICT (id) DO NOTHING`,
    [IDS.ROLE_TEACHER, JSON.stringify(teacherAcls), IDS.ROLE_PARENT, JSON.stringify(parentAcls), IDS.CAMPUS_1, IDS.ROLE_STUDENT, JSON.stringify(studentAcls)]
  );

  const teacherHash = await bcrypt.hash('teacher123', 10);
  const parentHash = await bcrypt.hash('parent123', 10);
  const studentHash = await bcrypt.hash('student123', 10);

  await query(
    `INSERT INTO app_users (id, organization_id, default_campus_id, username, password_hash, full_name, email, mobile, user_type, is_super_admin, has_multi_campus_access, has_dual_persona, active_persona)
     VALUES ($1, $2, $3, 'teacher', $4, 'Ramesh Verma', 'ramesh@teckausigy.local', '9811223344', 'Staff', false, false, false, 1),
            ($5, $2, $3, 'parent', $6, 'Rajesh Sharma', 'rajesh.parent@teckausigy.local', '9810011223', 'Parent', false, false, false, 2),
            ($7, $2, $3, 'student', $8, 'Aarav Sharma', 'aarav@teckausigy.local', '9810011223', 'Student', false, false, false, 1)
     ON CONFLICT (username) DO NOTHING`,
    [IDS.USER_TEACHER, IDS.ORG_ID, IDS.CAMPUS_1, teacherHash, IDS.USER_PARENT, parentHash, IDS.USER_STUDENT, studentHash]
  );

  await query(
    `INSERT INTO user_roles (user_id, role_id, campus_id)
     VALUES ($1, $2, $3), ($4, $5, $3), ($6, $7, $3)
     ON CONFLICT DO NOTHING`,
    [IDS.USER_TEACHER, IDS.ROLE_TEACHER, IDS.CAMPUS_1, IDS.USER_PARENT, IDS.ROLE_PARENT, IDS.USER_STUDENT, IDS.ROLE_STUDENT]
  );

  await query(`UPDATE employees SET user_id = $1 WHERE id = $2 AND user_id IS NULL`, [IDS.USER_TEACHER, IDS.EMP_2]);
  await query(`UPDATE students SET user_id = $1 WHERE enrollment_no = 'DPS/2026/001' AND user_id IS NULL`, [IDS.USER_STUDENT]);

  // Seed 7 days of real attendance if missing
  const stRes = await query(`SELECT id, batch_id FROM students WHERE campus_id = $1`, [IDS.CAMPUS_1]);
  const empRes = await query(`SELECT id FROM employees WHERE campus_id = $1`, [IDS.CAMPUS_1]);
  for (let i = 6; i >= 0; i--) {
    const dt = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    for (let sIdx = 0; sIdx < stRes.rows.length; sIdx++) {
      const st = stRes.rows[sIdx];
      const status = (i === 2 && sIdx === stRes.rows.length - 1) ? 'Absent' : 'Present';
      await query(
        `INSERT INTO student_attendance (campus_id, batch_id, student_id, attendance_date, status)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT (student_id, attendance_date) DO NOTHING`,
        [IDS.CAMPUS_1, st.batch_id, st.id, dt, status]
      );
    }
    for (const emp of empRes.rows) {
      await query(
        `INSERT INTO employee_attendance (campus_id, employee_id, attendance_date, status)
         VALUES ($1, $2, $3, 'Present') ON CONFLICT (employee_id, attendance_date) DO NOTHING`,
        [IDS.CAMPUS_1, emp.id, dt]
      );
    }
  }

  // Seed real campus events if empty
  const evCnt = await query(`SELECT COUNT(*)::int AS c FROM campus_events WHERE campus_id = $1`, [IDS.CAMPUS_1]);
  if ((evCnt.rows[0]?.c || 0) === 0) {
    await query(
      `INSERT INTO campus_events (campus_id, title, description, start_date, end_date, start_time, end_time, event_type)
       VALUES ($1, 'Parent-Teacher Meeting', 'Term 1 Academic Review', CURRENT_DATE + 5, CURRENT_DATE + 5, '09:00', '13:00', 'Academic'),
              ($1, 'Annual Science & Robotics Expo', 'Teckausigy Main Auditorium', CURRENT_DATE + 12, CURRENT_DATE + 12, '10:00', '16:00', 'Event')`,
      [IDS.CAMPUS_1]
    );
  }
}

async function initDatabase() {
  const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await pool.query(schemaSql);
  await runMigrations();

  const existing = await query('SELECT id FROM organizations WHERE id = $1', [IDS.ORG_ID]);
  if (existing.rows.length > 0) {
    await seedMultiRoleAndActivity();
    console.log('[DB] Schema verified & already seeded.');
    return;
  }

  console.log('[DB] Seeding initial Teckausigy campus dataset...');
  const acls = loadAcls();
  const adminHash = await bcrypt.hash('admin123', 10);

  await query(
    `INSERT INTO organizations (id, code, name, logo) VALUES ($1, $2, $3, $4)`,
    [IDS.ORG_ID, 'DPS', 'Teckausigy Campus (DPS)', '/app/images/logo/logo.png']
  );

  await query(
    `INSERT INTO campuses (id, organization_id, code, name, campus_type, logo, is_default)
     VALUES ($1, $2, 'DPSLC01', 'Teckausigy Public School, Narayan Vihar', 0, '/app/images/logo/logo.png', true),
            ($3, $2, 'AJMER', 'Teckausigy Ajmer Campus', 0, '/app/images/logo/logo.png', false)`,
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
     VALUES ($1, $2, $3, 'admin', $4, 'Dinesh Kumar Sharma', 'admin@teckausigy.local', '9876543210', 'Staff', true, true, true)`,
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
     VALUES ($1, $2, $3, 'EMP001', 'Dinesh', 'Kumar', 'Sharma', 'admin@teckausigy.local', '9876543210', '06/04/2026', 'NonTeaching', $4, $5),
            ($6, $2, NULL, 'DPS/26/04/0002', 'Ramesh', '', 'Verma', 'ramesh@teckausigy.local', '9811223344', '10/04/2026', 'Teaching', $4, $5),
            ($7, $2, NULL, 'DPS/26/08/0008', 'Rubika', 'Kumari', 'Liyakat', 'rubika@teckausigy.local', '9822334455', '15/05/2026', 'Teaching', $4, $5)`,
    [IDS.EMP_ADMIN, IDS.CAMPUS_1, IDS.USER_ADMIN, IDS.DEPT_IT, IDS.DESIG_TGT, IDS.EMP_2, IDS.EMP_3]
  );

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

  const fcTuition = (await query(`INSERT INTO fee_categories (campus_id, name, code) VALUES ($1, 'Tuition Fee', 'TUI') RETURNING id`, [IDS.CAMPUS_1])).rows[0].id;
  const fcExam = (await query(`INSERT INTO fee_categories (campus_id, name, code) VALUES ($1, 'Examination Fee', 'EXM') RETURNING id`, [IDS.CAMPUS_1])).rows[0].id;

  await query(
    `INSERT INTO ledgers (campus_id, name, group_name, code, opening_balance, current_balance)
     VALUES ($1, 'Cash In Hand', 'Current Assets', 'CASH-01', 25000, 48500),
            ($1, 'HDFC School Collection A/c', 'Bank Accounts', 'BANK-01', 150000, 325000),
            ($1, 'Tuition Fee Income', 'Direct Incomes', 'INC-TUI', 0, 185000)`,
    [IDS.CAMPUS_1]
  );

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
      [IDS.CAMPUS_1, IDS.AY_1, bInfo.courseId, bInfo.batchId, eno, String(i + 1), fn, ln, gen, father, mob, `${fn.toLowerCase()}@teckausigy.local`]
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
      `INSERT INTO payments (campus_id, student_id, reference_no, payment_mode, amount, status, remarks, payment_date)
       VALUES ($1, $2, $3, 'Online', 18000, 'Completed', 'Q1 Fee Collected', NOW())`,
      [IDS.CAMPUS_1, sid, `RCP-2026-100${i + 1}`]
    );
  }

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

  const enqSeed = [
    ['ENQ-2026-001', 'Ananya Roy', '9871100001', 'ananya.roy@teckausigy.local', '00000000-0000-0000-0000-000000000002', 'KG-I', stages[1][0], 'Meta Ads', 'Hot'],
    ['ENQ-2026-002', 'Raghav Sharma', '9871100002', 'raghav.s@teckausigy.local', '00000000-0000-0000-0000-000000000002', 'KG-I', stages[0][0], 'Website', 'Hot'],
    ['ENQ-2026-003', 'Sachin Sharma', '9871100003', 'sachin.s@teckausigy.local', '00000000-0000-0000-0000-000000000010', 'XI', stages[4][0], 'Google Ads', 'Hot'],
    ['ENQ-2026-004', 'Kavya Nair', '9871100004', 'kavya.n@teckausigy.local', '00000000-0000-0000-0000-000000000004', 'I', stages[2][0], 'Walk-In', 'Warm'],
    ['ENQ-2026-005', 'Rohan Mehta', '9871100005', 'rohan.m@teckausigy.local', '00000000-0000-0000-0000-00000000000c', 'IX', stages[3][0], 'Shiksha', 'Warm'],
    ['ENQ-2026-006', 'Sneha Patil', '9871100006', 'sneha.p@teckausigy.local', '00000000-0000-0000-0000-00000000000d', 'X', stages[0][0], 'Justdial', 'Cold'],
    ['ENQ-2026-007', 'Arjun Rao', '9871100007', 'arjun.r@teckausigy.local', '00000000-0000-0000-0000-000000000011', 'XII', stages[5][0], 'Website', 'Hot'],
    ['ENQ-2026-008', 'Meera Joshi', '9871100008', 'meera.j@teckausigy.local', '00000000-0000-0000-0000-000000000001', 'NURSERY', stages[6][0], 'Walk-In', 'Cold']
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

  await query(
    `INSERT INTO lms_courses (campus_id, title, description, course_id) VALUES ($1, 'Mathematics Foundation - Grade X', 'Complete NCERT & Olympiad prep', '00000000-0000-0000-0000-00000000000d')`,
    [IDS.CAMPUS_1]
  );
  await query(
    `INSERT INTO online_assessments (campus_id, title, description, duration_minutes, total_marks) VALUES ($1, 'Teckausigy Scholarship Test 2026', 'Mathematics, Science & Reasoning', 60, 100)`,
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
    `INSERT INTO app_notifications (campus_id, user_id, title, body, category) VALUES ($1, $2, 'Self-Hosted Teckausigy Live', 'Running completely on your own PostgreSQL 18, Groq AI, Cloudflare R2, Firebase RTDB & Razorpay stack.', 'Announcement')`,
    [IDS.CAMPUS_1, IDS.USER_ADMIN]
  );
  await query(
    `INSERT INTO whatsapp_templates (campus_id, name, event, body_text)
     VALUES ($1, 'admission_welcome', 'AdmissionEnquiryAdded', 'Hello {{1}}, thank you for enquiring about admission at Teckausigy ({{2}}).'),
            ($1, 'fee_reminder', 'DueFeeNotification', 'Dear Parent, fee installment of INR {{1}} is due on {{2}} at Teckausigy.')`,
    [IDS.CAMPUS_1]
  );

  // Store only safe non-secret display metadata in app_settings (actual secrets live strictly in .env)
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
      IsConfigured: Boolean(config.razorpay.keyId && config.razorpay.keySecret),
      MerchantName: config.razorpay.merchantName,
      ThemeColor: '#6D28D9'
    },
    WhatsAppSettings: {
      BusinessAccountId: config.whatsapp.wabaId,
      BusinessPhoneNumberId: config.whatsapp.phoneNumberId,
      IsConfigured: Boolean(config.whatsapp.accessToken),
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

  await seedMultiRoleAndActivity();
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
