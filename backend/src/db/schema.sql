-- ==============================================================================
-- TECKAUSIGY — COMPLETE POSTGRESQL 18 SCHEMA
-- ==============================================================================
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. ORGANIZATIONS, CAMPUSES & ACADEMIC YEARS
CREATE TABLE IF NOT EXISTS organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(32) UNIQUE NOT NULL,
  name VARCHAR(255) NOT NULL,
  logo TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS campuses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
  code VARCHAR(32) NOT NULL,
  name VARCHAR(255) NOT NULL,
  campus_type INT DEFAULT 0, -- 0=School, 1=College, 2=University, 3=Coaching
  timezone VARCHAR(64) DEFAULT 'Asia/Kolkata',
  currency VARCHAR(16) DEFAULT 'INR',
  country_code VARCHAR(16) DEFAULT '+91',
  date_format VARCHAR(32) DEFAULT 'dd/MM/yyyy',
  date_time_format VARCHAR(32) DEFAULT 'DD/MM/YYYY HH:mm',
  logo TEXT,
  is_default BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS academic_years (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID REFERENCES campuses(id) ON DELETE CASCADE,
  name VARCHAR(64) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_current BOOLEAN DEFAULT FALSE,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. USERS, ROLES, ACLS, TOKENS, QR AUTH & SETTINGS
CREATE TABLE IF NOT EXISTS app_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES organizations(id),
  default_campus_id UUID REFERENCES campuses(id),
  username VARCHAR(128) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  full_name VARCHAR(255) NOT NULL,
  email VARCHAR(255),
  mobile VARCHAR(32),
  user_type VARCHAR(32) DEFAULT 'Staff', -- Staff, Student, Parent, ExternalStudent
  is_super_admin BOOLEAN DEFAULT FALSE,
  has_multi_campus_access BOOLEAN DEFAULT TRUE,
  has_dual_persona BOOLEAN DEFAULT FALSE,
  active_persona INT DEFAULT 1,
  gender VARCHAR(16) DEFAULT 'Male',
  thumbnail_url TEXT,
  app_config JSONB DEFAULT '{"Theme":"teckausigy","Mode":"Light","DateTimeFormatName":null,"NavLayout":"sidebar","SidebarState":"expanded"}'::jsonb,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID REFERENCES campuses(id) ON DELETE CASCADE,
  name VARCHAR(128) NOT NULL,
  description TEXT,
  acls JSONB DEFAULT '[]'::jsonb,
  is_system BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_roles (
  user_id UUID REFERENCES app_users(id) ON DELETE CASCADE,
  role_id UUID REFERENCES roles(id) ON DELETE CASCADE,
  campus_id UUID REFERENCES campuses(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, role_id, campus_id)
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  token VARCHAR(128) PRIMARY KEY,
  user_id UUID REFERENCES app_users(id) ON DELETE CASCADE,
  campus_id UUID,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS qr_auth_sessions (
  session_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  status VARCHAR(32) DEFAULT 'Pending', -- Pending, Scanned, Authorized, Expired
  authorized_user_id UUID,
  device_info TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS otp_requests (
  guid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES app_users(id) ON DELETE CASCADE,
  target VARCHAR(255) NOT NULL,
  channel VARCHAR(16) DEFAULT 'Email',
  purpose VARCHAR(32) DEFAULT 'login', -- login, reset_password, signup
  otp_hash TEXT NOT NULL,
  attempts INT DEFAULT 0,
  used BOOLEAN DEFAULT FALSE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS revoked_tokens (
  jti VARCHAR(64) PRIMARY KEY,
  user_id UUID,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS auth_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  user_id UUID,
  username VARCHAR(128),
  user_type VARCHAR(32) DEFAULT 'Staff',
  login_type VARCHAR(32) DEFAULT 'Password', -- Password, OTP, QRCode, RefreshToken, PasswordReset, Logout, Signup
  device_platform VARCHAR(64) DEFAULT 'Web',
  ip_address VARCHAR(64),
  status VARCHAR(32) DEFAULT 'Success', -- Success, Failed
  failure_reason TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES app_users(id) ON DELETE CASCADE,
  user_type VARCHAR(32) DEFAULT 'Staff',
  device_name VARCHAR(128) DEFAULT 'Web Browser',
  os VARCHAR(64) DEFAULT 'Windows',
  platform VARCHAR(64) DEFAULT 'Web',
  location VARCHAR(128) DEFAULT 'Self-Hosted Campus',
  is_trusted BOOLEAN DEFAULT TRUE,
  is_active BOOLEAN DEFAULT TRUE,
  is_current BOOLEAN DEFAULT TRUE,
  last_active TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS campus_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID REFERENCES campuses(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  start_time VARCHAR(16) DEFAULT '09:00',
  end_time VARCHAR(16) DEFAULT '13:00',
  event_type VARCHAR(64) DEFAULT 'Academic',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS visitors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID REFERENCES campuses(id) ON DELETE CASCADE,
  visitor_name VARCHAR(255) NOT NULL,
  mobile VARCHAR(32),
  purpose VARCHAR(255),
  host_employee_id UUID,
  host_user_id UUID,
  approval_status VARCHAR(32) DEFAULT 'Pending',
  check_in_at TIMESTAMPTZ,
  check_out_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS app_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  setting_name VARCHAR(128) NOT NULL,
  setting_group VARCHAR(128) DEFAULT 'General',
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (campus_id, setting_name)
);

-- 3. ACADEMICS: COURSES, BATCHES, SUBJECTS, TIMETABLE, LESSON PLANS
CREATE TABLE IF NOT EXISTS courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID REFERENCES campuses(id) ON DELETE CASCADE,
  name VARCHAR(128) NOT NULL,
  code VARCHAR(32) NOT NULL,
  sequence_order INT DEFAULT 1,
  description TEXT,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID REFERENCES campuses(id) ON DELETE CASCADE,
  academic_year_id UUID REFERENCES academic_years(id),
  course_id UUID REFERENCES courses(id) ON DELETE CASCADE,
  name VARCHAR(128) NOT NULL,
  code VARCHAR(32),
  section VARCHAR(32) DEFAULT 'A',
  capacity INT DEFAULT 40,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID REFERENCES campuses(id) ON DELETE CASCADE,
  name VARCHAR(128) NOT NULL,
  code VARCHAR(32) NOT NULL,
  is_elective BOOLEAN DEFAULT FALSE,
  max_marks NUMERIC(10,2) DEFAULT 100,
  passing_marks NUMERIC(10,2) DEFAULT 33,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS batch_subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  batch_id UUID REFERENCES batches(id) ON DELETE CASCADE,
  subject_id UUID REFERENCES subjects(id) ON DELETE CASCADE,
  teacher_id UUID
);

-- 4. HRMS: DEPARTMENTS, DESIGNATIONS, SHIFTS, EMPLOYEES & ATTENDANCE
CREATE TABLE IF NOT EXISTS departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  name VARCHAR(128) NOT NULL,
  code VARCHAR(32)
);

CREATE TABLE IF NOT EXISTS designations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  name VARCHAR(128) NOT NULL,
  code VARCHAR(32)
);

CREATE TABLE IF NOT EXISTS employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID REFERENCES campuses(id) ON DELETE CASCADE,
  user_id UUID REFERENCES app_users(id),
  employee_code VARCHAR(64) NOT NULL,
  first_name VARCHAR(128) NOT NULL,
  middle_name VARCHAR(128) DEFAULT '',
  last_name VARCHAR(128) DEFAULT '',
  gender VARCHAR(16) DEFAULT 'Male',
  date_of_birth VARCHAR(32) DEFAULT '01/01/1990',
  email VARCHAR(255),
  mobile VARCHAR(32),
  date_of_joining VARCHAR(32),
  staff_category VARCHAR(64) DEFAULT 'Teaching',
  department_id UUID REFERENCES departments(id),
  designation_id UUID REFERENCES designations(id),
  shift_name VARCHAR(64) DEFAULT 'General Shift',
  shift_start VARCHAR(16) DEFAULT '08:30',
  shift_end VARCHAR(16) DEFAULT '15:30',
  status VARCHAR(32) DEFAULT 'Active',
  thumbnail_url TEXT,
  extra JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS employee_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  employee_id UUID REFERENCES employees(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL,
  status VARCHAR(32) DEFAULT 'Present',
  check_in TIMESTAMPTZ,
  check_out TIMESTAMPTZ,
  source VARCHAR(32) DEFAULT 'Manual',
  remarks TEXT
);

-- 5. STUDENTS & ATTENDANCE
CREATE TABLE IF NOT EXISTS students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID REFERENCES campuses(id) ON DELETE CASCADE,
  user_id UUID REFERENCES app_users(id),
  academic_year_id UUID REFERENCES academic_years(id),
  course_id UUID REFERENCES courses(id),
  batch_id UUID REFERENCES batches(id),
  enrollment_no VARCHAR(64) UNIQUE NOT NULL,
  roll_no VARCHAR(32),
  first_name VARCHAR(128) NOT NULL,
  middle_name VARCHAR(128) DEFAULT '',
  last_name VARCHAR(128) DEFAULT '',
  gender VARCHAR(16) DEFAULT 'Male',
  date_of_birth VARCHAR(32),
  email VARCHAR(255),
  mobile VARCHAR(32),
  father_name VARCHAR(255),
  mother_name VARCHAR(255),
  father_mobile VARCHAR(32),
  address TEXT,
  admission_date DATE DEFAULT CURRENT_DATE,
  status VARCHAR(32) DEFAULT 'Active',
  extra JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS student_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  batch_id UUID REFERENCES batches(id) ON DELETE CASCADE,
  student_id UUID REFERENCES students(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL,
  status VARCHAR(32) DEFAULT 'Present',
  remarks TEXT,
  UNIQUE (student_id, attendance_date)
);

-- 6. CRM & ADMISSIONS SUBSYSTEM
CREATE TABLE IF NOT EXISTS crm_admission_stages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  name VARCHAR(128) NOT NULL,
  sequence_order INT NOT NULL,
  color_code VARCHAR(32) DEFAULT '#3B82F6',
  sla_hours INT DEFAULT 24,
  is_default BOOLEAN DEFAULT FALSE,
  is_terminal_won BOOLEAN DEFAULT FALSE,
  is_terminal_lost BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS crm_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  config_type VARCHAR(64) NOT NULL, -- LeadSource, LeadSubSource, Tag, LossReason
  name VARCHAR(128) NOT NULL,
  description TEXT,
  color_code VARCHAR(32) DEFAULT '#3B82F6',
  is_active BOOLEAN DEFAULT TRUE,
  sequence_order INT DEFAULT 1
);

CREATE TABLE IF NOT EXISTS crm_enquiry_agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  employee_id UUID REFERENCES employees(id),
  name VARCHAR(255) NOT NULL,
  employee_code VARCHAR(64),
  is_caller BOOLEAN DEFAULT TRUE,
  is_counsellor BOOLEAN DEFAULT TRUE,
  is_deleted BOOLEAN DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS crm_enquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID REFERENCES campuses(id),
  academic_year_id UUID REFERENCES academic_years(id),
  enquiry_no VARCHAR(64) NOT NULL,
  student_name VARCHAR(255) NOT NULL,
  father_name VARCHAR(255),
  mother_name VARCHAR(255),
  mobile VARCHAR(32) NOT NULL,
  email VARCHAR(255),
  gender VARCHAR(16) DEFAULT 'Male',
  date_of_birth VARCHAR(32),
  city VARCHAR(128),
  address TEXT,
  course_id UUID REFERENCES courses(id),
  course_name VARCHAR(128),
  stage_id UUID REFERENCES crm_admission_stages(id),
  counsellor_id UUID,
  caller_id UUID,
  source VARCHAR(128) DEFAULT 'WalkIn',
  reference_name VARCHAR(255),
  lead_priority VARCHAR(32) DEFAULT 'Warm', -- Hot, Warm, Cold
  provider VARCHAR(64),
  external_lead_id VARCHAR(128),
  utm_source VARCHAR(128),
  utm_medium VARCHAR(128),
  utm_campaign VARCHAR(128),
  remarks TEXT,
  status VARCHAR(32) DEFAULT 'Open', -- Open, Won, Lost, Converted
  converted_student_id UUID REFERENCES students(id),
  sort_order INT DEFAULT 0,
  stage_entered_at TIMESTAMPTZ DEFAULT NOW(),
  extra JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS crm_enquiry_followups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  enquiry_id UUID REFERENCES crm_enquiries(id) ON DELETE CASCADE,
  activity_type VARCHAR(64) DEFAULT 'FollowUpAdded',
  channel VARCHAR(64) DEFAULT 'Call',
  description TEXT NOT NULL,
  next_followup_date TIMESTAMPTZ,
  is_completed BOOLEAN DEFAULT FALSE,
  created_by_name VARCHAR(255) DEFAULT 'Dinesh Kumar Sharma',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS crm_enquiry_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  enquiry_id UUID REFERENCES crm_enquiries(id) ON DELETE CASCADE,
  demand_number VARCHAR(64),
  receipt_number VARCHAR(64),
  category VARCHAR(64) DEFAULT 'ApplicationFee',
  amount NUMERIC(12,2) NOT NULL,
  payment_mode VARCHAR(32) DEFAULT 'Online',
  status VARCHAR(32) DEFAULT 'Pending', -- Pending, Paid, Failed, Refunded
  razorpay_order_id VARCHAR(128),
  razorpay_payment_id VARCHAR(128),
  due_date DATE,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS crm_enquiry_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  enquiry_id UUID REFERENCES crm_enquiries(id) ON DELETE CASCADE,
  offer_number VARCHAR(64),
  course_id UUID,
  seat_lock_amount NUMERIC(12,2) DEFAULT 25000,
  scholarship_percent NUMERIC(5,2) DEFAULT 0,
  expiry_date DATE,
  status VARCHAR(32) DEFAULT 'Generated', -- Generated, Accepted, Voided, Cancelled
  remarks TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS crm_webhook_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  api_key VARCHAR(128) NOT NULL,
  is_auto_assignment_enabled BOOLEAN DEFAULT TRUE,
  assignment_strategy VARCHAR(32) DEFAULT 'RoundRobin',
  default_stage_id UUID,
  allow_duplicate_leads BOOLEAN DEFAULT FALSE
);

-- 7. FINANCE, FEES, RAZORPAY PAYMENTS, WALLETS & ACCOUNTING
CREATE TABLE IF NOT EXISTS fee_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  name VARCHAR(128) NOT NULL,
  code VARCHAR(32),
  description TEXT,
  is_refundable BOOLEAN DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS fee_installments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  student_id UUID REFERENCES students(id) ON DELETE CASCADE,
  fee_category_id UUID REFERENCES fee_categories(id),
  installment_name VARCHAR(128) NOT NULL,
  amount NUMERIC(12,2) NOT NULL,
  waiver_amount NUMERIC(12,2) DEFAULT 0,
  fine_amount NUMERIC(12,2) DEFAULT 0,
  paid_amount NUMERIC(12,2) DEFAULT 0,
  due_date DATE NOT NULL,
  status VARCHAR(32) DEFAULT 'Due' -- Due, Partial, Paid
);

CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  student_id UUID REFERENCES students(id),
  reference_no VARCHAR(64) NOT NULL,
  transaction_id VARCHAR(128),
  gateway_order_id VARCHAR(128),
  payment_mode VARCHAR(32) DEFAULT 'Cash', -- Cash, Online, UPI, Card, Cheque
  amount NUMERIC(12,2) NOT NULL,
  fine NUMERIC(12,2) DEFAULT 0,
  status VARCHAR(32) DEFAULT 'Completed', -- Pending, Completed, Failed, Voided
  remarks TEXT,
  payment_date TIMESTAMPTZ DEFAULT NOW(),
  metadata JSONB DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS ledgers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  name VARCHAR(128) NOT NULL,
  group_name VARCHAR(128) NOT NULL,
  code VARCHAR(32),
  opening_balance NUMERIC(14,2) DEFAULT 0,
  current_balance NUMERIC(14,2) DEFAULT 0
);

CREATE TABLE IF NOT EXISTS vouchers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  voucher_no VARCHAR(64) NOT NULL,
  voucher_type VARCHAR(32) NOT NULL, -- Receipt, Payment, Journal, Contra
  voucher_date DATE DEFAULT CURRENT_DATE,
  amount NUMERIC(14,2) NOT NULL,
  narration TEXT,
  lines JSONB DEFAULT '[]'::jsonb,
  status VARCHAR(32) DEFAULT 'Approved',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. LMS, ONLINE ASSESSMENTS & EXAMS
CREATE TABLE IF NOT EXISTS lms_courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  course_id UUID REFERENCES courses(id),
  thumbnail_url TEXT,
  is_published BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lms_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  title VARCHAR(255) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(128),
  size_bytes BIGINT DEFAULT 0,
  storage_provider VARCHAR(32) DEFAULT 's3',
  storage_key TEXT NOT NULL,
  upload_status VARCHAR(32) DEFAULT 'Completed',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS online_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  duration_minutes INT DEFAULT 60,
  total_marks NUMERIC(10,2) DEFAULT 100,
  status VARCHAR(32) DEFAULT 'Published',
  config JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 9. COMMUNICATIONS (CHATEGY, WHATSAPP, SMS, EMAIL, NOTIFICATIONS)
CREATE TABLE IF NOT EXISTS chategy_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  title VARCHAR(255),
  is_group BOOLEAN DEFAULT FALSE,
  participants JSONB DEFAULT '[]'::jsonb,
  last_message_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chategy_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID REFERENCES chategy_conversations(id) ON DELETE CASCADE,
  sender_user_id UUID REFERENCES app_users(id),
  sender_name VARCHAR(255),
  body TEXT NOT NULL,
  attachment_key TEXT,
  is_read BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS whatsapp_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  phone_number VARCHAR(32) NOT NULL,
  profile_name VARCHAR(255),
  recipient_type VARCHAR(32) DEFAULT 'Lead',
  unread_count INT DEFAULT 0,
  is_active BOOLEAN DEFAULT TRUE,
  last_message_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS whatsapp_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES whatsapp_sessions(id) ON DELETE CASCADE,
  direction VARCHAR(16) DEFAULT 'Outbound', -- Inbound, Outbound
  message_text TEXT,
  message_type VARCHAR(32) DEFAULT 'text',
  external_message_id VARCHAR(128),
  status VARCHAR(32) DEFAULT 'Sent',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS whatsapp_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  name VARCHAR(128) NOT NULL,
  event VARCHAR(128),
  language_code VARCHAR(16) DEFAULT 'en',
  body_text TEXT,
  status VARCHAR(32) DEFAULT 'APPROVED',
  is_enabled BOOLEAN DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS notification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  channel VARCHAR(32) NOT NULL, -- Email, SMS, WhatsApp, App
  recipient VARCHAR(255) NOT NULL,
  subject VARCHAR(255),
  body TEXT,
  status VARCHAR(32) DEFAULT 'Sent',
  provider_response JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS app_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  user_id UUID,
  title VARCHAR(255) NOT NULL,
  body TEXT,
  priority VARCHAR(32) DEFAULT 'Medium',
  category VARCHAR(64) DEFAULT 'Announcement',
  status VARCHAR(32) DEFAULT 'Sent',
  sent_at TIMESTAMPTZ DEFAULT NOW(),
  read_at TIMESTAMPTZ
);

-- 10. TRANSPORT, HOSTEL, LIBRARY, INVENTORY, BIOMETRIC, CMS & UNIVERSAL ENTITY STORE
CREATE TABLE IF NOT EXISTS transport_vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  name VARCHAR(128) NOT NULL,
  registration_no VARCHAR(64) NOT NULL,
  capacity INT DEFAULT 40,
  driver_name VARCHAR(255),
  driver_mobile VARCHAR(32),
  status VARCHAR(32) DEFAULT 'Active'
);

CREATE TABLE IF NOT EXISTS transport_trips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  vehicle_id UUID REFERENCES transport_vehicles(id),
  route_name VARCHAR(128),
  trip_type VARCHAR(32) DEFAULT 'Pickup',
  status VARCHAR(32) DEFAULT 'Active',
  lat NUMERIC(10,7) DEFAULT 26.9124,
  lng NUMERIC(10,7) DEFAULT 75.7873,
  started_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS generic_entities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID,
  entity_type VARCHAR(128) NOT NULL,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_generic_entities_type ON generic_entities (entity_type, campus_id);
CREATE INDEX IF NOT EXISTS idx_crm_enquiries_campus ON crm_enquiries (campus_id, stage_id);
CREATE INDEX IF NOT EXISTS idx_students_campus ON students (campus_id, course_id, batch_id);
CREATE INDEX IF NOT EXISTS idx_fee_installments_student ON fee_installments (student_id, status);
CREATE INDEX IF NOT EXISTS idx_auth_logs_created ON auth_logs (campus_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_otp_requests_target ON otp_requests (target, expires_at DESC);
ALTER TABLE qr_auth_sessions ADD COLUMN IF NOT EXISTS device_info TEXT;
ALTER TABLE qr_auth_sessions ADD COLUMN IF NOT EXISTS branch_code VARCHAR(64);
CREATE UNIQUE INDEX IF NOT EXISTS idx_emp_att_unique ON employee_attendance (employee_id, attendance_date);
