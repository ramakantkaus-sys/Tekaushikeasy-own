const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');

const { isAllowedUpload, safeEqualText, escapeXml, resolveSafeStoragePath } = require('../src/utils/security');
const { validateSafeAiSql } = require('../src/integrations/groqAi');
const { requireStaff, requireSuperAdminOrAcl, requireSelfOrStaff } = require('../src/middleware/auth');
const { createRateLimiter } = require('../src/middleware/rateLimit');
const razorpayService = require('../src/integrations/razorpayService');

test('AI SQL validator permits bounded allowlisted SELECT queries and blocks PII / injection', () => {
  const ok = validateSafeAiSql('SELECT id, student_name FROM crm_enquiries ORDER BY created_at DESC');
  assert(ok.sql.includes('LIMIT 100'));
  assert.deepEqual(ok.tables, ['crm_enquiries']);

  // Block sensitive user/auth tables
  assert.throws(() => validateSafeAiSql('SELECT id, password_hash FROM app_users'), /blocked/i);
  assert.throws(() => validateSafeAiSql('SELECT token FROM refresh_tokens'), /blocked/i);
  assert.throws(() => validateSafeAiSql('SELECT * FROM information_schema.tables'), /unsafe|blocked/i);

  // Block comments, stacked queries, DDL/DML, pg_sleep DoS
  assert.throws(() => validateSafeAiSql('SELECT * FROM students; DROP TABLE students'), /unsafe/i);
  assert.throws(() => validateSafeAiSql('SELECT * FROM students /* bypass */'), /unsafe/i);
  assert.throws(() => validateSafeAiSql('SELECT pg_sleep(10) FROM students'), /unsafe/i);
  assert.throws(() => validateSafeAiSql('WITH x AS (SELECT * FROM app_users) SELECT * FROM x'), /rejected|unsafe/i);
});

test('Storage path resolver blocks directory traversal, null bytes, and sibling-prefix escapes', () => {
  const root = path.resolve(__dirname, '../uploads');
  assert.equal(resolveSafeStoragePath(root, '../../etc/passwd'), null);
  assert.equal(resolveSafeStoragePath(root, '%2e%2e/%2e%2e/secret.txt'), null);
  assert.equal(resolveSafeStoragePath(root, 'foo\0bar.txt'), null);
  assert.equal(resolveSafeStoragePath(root, '/abs/path.txt'), null);
  const valid = resolveSafeStoragePath(root, 'campus1/lms/notes.pdf');
  assert(valid && valid.startsWith(root + path.sep));
});

test('Upload filter allows educational media/docs and blocks HTML/SVG/EXE XSS payloads', () => {
  assert.equal(isAllowedUpload('chemistry-notes.pdf'), true);
  assert.equal(isAllowedUpload('lecture.mp4'), true);
  assert.equal(isAllowedUpload('diagram.png'), true);
  assert.equal(isAllowedUpload('payload.html'), false);
  assert.equal(isAllowedUpload('xss.svg'), false);
  assert.equal(isAllowedUpload('shell.php'), false);
  assert.equal(isAllowedUpload('script.js'), false);
});

test('escapeXml prevents XML tag injection in Tally accounting exports', () => {
  const escaped = escapeXml('Fee <Receipt> & "Narration" \'test\'');
  assert.equal(escaped, 'Fee &lt;Receipt&gt; &amp; &quot;Narration&quot; &apos;test&apos;');
});

test('safeEqualText performs constant-time comparison accurately', () => {
  assert.equal(safeEqualText('secret-key-1', 'secret-key-1'), true);
  assert.equal(safeEqualText('secret-key-1', 'secret-key-2'), false);
  assert.equal(safeEqualText('', ''), false);
});

test('Razorpay webhook rejects missing or tampered signatures', () => {
  assert.equal(razorpayService.verifyWebhookSignature('{"event":"payment.captured"}', ''), false);
  assert.equal(razorpayService.verifyWebhookSignature('{"event":"payment.captured"}', 'bad_sig'), false);
});

test('RBAC middleware enforces Staff, ACL, and Self-or-Staff ownership cleanly', () => {
  const mkRes = () => ({ code: 200, status(c) { this.code = c; return this; }, json() { return this; } });

  // Student (UserType = 4) rejected on Staff-only route
  const rStudent = mkRes();
  let passed = false;
  requireStaff({ auth: { UserType: 4, IsSuperAdmin: false } }, rStudent, () => { passed = true; });
  assert.equal(passed, false);
  assert.equal(rStudent.code, 403);

  // Staff (UserType = 1) allowed
  const rStaff = mkRes();
  requireStaff({ auth: { UserType: 1, IsSuperAdmin: false } }, rStaff, () => { passed = true; });
  assert.equal(passed, true);

  // Self student allowed on own ID, blocked on another student ID
  let selfOk = false;
  requireSelfOrStaff('studentId')({ auth: { UserType: 4, IsSuperAdmin: false, StudentEnrollmentId: 'stu-1' }, params: { studentId: 'stu-1' } }, mkRes(), () => { selfOk = true; });
  assert.equal(selfOk, true);

  const rIdor = mkRes();
  let idorOk = false;
  requireSelfOrStaff('studentId')({ auth: { UserType: 4, IsSuperAdmin: false, StudentEnrollmentId: 'stu-1' }, params: { studentId: 'stu-2' } }, rIdor, () => { idorOk = true; });
  assert.equal(idorOk, false);
  assert.equal(rIdor.code, 403);

  // ACL guard
  const rAcl = mkRes();
  let aclOk = false;
  requireSuperAdminOrAcl('access_ai_report_engine')({ auth: { IsSuperAdmin: false, ACLs: ['view_homework'] } }, rAcl, () => { aclOk = true; });
  assert.equal(aclOk, false);
  assert.equal(rAcl.code, 403);
});

test('Rate limiter blocks excess requests with 429', () => {
  const lim = createRateLimiter({ windowMs: 10000, max: 2, keyPrefix: 'kl-' + crypto.randomUUID().slice(0, 6) });
  const req = { ip: '10.0.0.10' };
  const mkRes = () => ({ statusCode: 200, setHeader() {}, status(c) { this.statusCode = c; return this; }, json() { return this; } });
  let count = 0;
  lim(req, mkRes(), () => count++);
  lim(req, mkRes(), () => count++);
  const r3 = mkRes();
  lim(req, r3, () => count++);
  assert.equal(count, 2);
  assert.equal(r3.statusCode, 429);
});
