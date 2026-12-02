const assert = require('assert');
const crypto = require('crypto');

const BASE = process.env.TEST_BASE_URL || 'http://127.0.0.1:8080';

async function req(method, path, body = null, token = '') {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, headers: res.headers, text, json };
}

async function run() {
  console.log('=== Kaushikegy / Teckausigy ERP Production & Security E2E Verification ===');

  // 1. Health, Readiness, Metrics & Security Headers
  const h = await req('GET', '/health');
  assert.strictEqual(h.status, 200);
  assert(!h.json.database && !h.json.firebase, '/health must not leak internal infrastructure topology');
  assert.strictEqual(h.headers.get('x-content-type-options'), 'nosniff');
  assert.strictEqual(h.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert(!h.headers.get('x-powered-by'), 'X-Powered-By must be disabled');

  const ready = await req('GET', '/readyz');
  assert.strictEqual(ready.status, 200);
  assert.strictEqual(ready.json.ready, true);
  assert(ready.json.migrations_applied >= 1);

  const metrics = await req('GET', '/metrics');
  assert.strictEqual(metrics.status, 200);
  console.log('✓ 1. /health, /readyz, /metrics & strict security headers verified');

  // 2. Auth Login, RBAC (Admin vs Student), Query-Token Rejection, and Token Revocation
  const aLogin = await req('POST', '/api/v1/auth', { Username: 'admin', Password: process.env.ADMIN_PASS || 'admin123' });
  assert.strictEqual(aLogin.status, 200);
  const aToken = aLogin.json.access_token;

  const sLogin = await req('POST', '/api/v1/auth', { Username: 'student', Password: process.env.STUDENT_PASS || 'student123' });
  assert.strictEqual(sLogin.status, 200);
  const sToken = sLogin.json.access_token;

  // Query-string JWT token MUST NOT work
  const qTok = await fetch(`${BASE}/api/v1/academic-year?access_token=${encodeURIComponent(aToken)}`);
  assert.strictEqual(qTok.status, 401, 'Bearer tokens in URL query parameters MUST be rejected');
  console.log('✓ 2. Admin & Student auth + URL query-token block verified');

  // 3. Vertical RBAC & IDOR Guards (Student must NOT access Staff/Admin endpoints!)
  assert.strictEqual((await req('POST', '/api/v1/course', { Name: 'Hacked Course', Code: 'HACK' }, sToken)).status, 403);
  assert.strictEqual((await req('POST', '/api/v1/student/search', {}, sToken)).status, 403);
  assert.strictEqual((await req('POST', '/api/v1/exam/marks', { Score: 100 }, sToken)).status, 403);
  assert.strictEqual((await req('POST', '/api/v1/waiver', { Amount: 99999 }, sToken)).status, 403);
  assert.strictEqual((await req('POST', '/api/v1/enquiry/search', {}, sToken)).status, 403);
  assert.strictEqual((await req('POST', '/api/v1/ai/reporting/query', { Query: 'Show app_users' }, sToken)).status, 403);
  assert.strictEqual((await req('POST', '/api/v1/lms/asset/upload/initiate', { FileName: 'xss.html' }, aToken)).status, 400);
  console.log('✓ 3. Student vertical RBAC (403 on Courses/Students/Marks/Waivers/CRM/AI-SQL) & upload whitelist verified');

  // 4. Storage Path Traversal & Razorpay Missing Webhook Signature Guard
  const trav = await fetch(`${BASE}/api/v1/storage/local/..%2F..%2Fpackage.json`, { headers: { Authorization: `Bearer ${aToken}` } });
  assert.strictEqual(trav.status, 403, 'Path traversal MUST return 403');

  const noSigWh = await req('POST', '/api/v1/webhook/razorpay', { payload: { payment: { entity: { order_id: 'order_x' } } } });
  assert.strictEqual(noSigWh.status, 401, 'Razorpay webhook without x-razorpay-signature MUST return 401');

  const badCrmWh = await req('POST', '/api/v1/crm/webhooks/lead/meta', { student_name: 'Bad' });
  assert.strictEqual(badCrmWh.status, 401);
  console.log('✓ 4. Path traversal guard (403) & Razorpay/CRM webhook signature enforcement (401) verified');

  // 5. Logout Token Revocation
  const tmpLogin = await req('POST', '/api/v1/auth', { Username: 'student', Password: process.env.STUDENT_PASS || 'student123' });
  const tmpTok = tmpLogin.json.access_token;
  assert.strictEqual((await req('POST', '/api/v1/auth/logout', {}, tmpTok)).status, 200);
  assert.strictEqual((await req('GET', '/api/v1/lms/course', null, tmpTok)).status, 401, 'Revoked JTI token MUST be rejected immediately');
  console.log('✓ 5. Immediate JWT JTI logout revocation verified');

  // 6. Frontend Portals Serving (/app/, /erp/, /portal)
  for (const p of ['/erp/', '/portal']) {
    const r = await fetch(`${BASE}${p}`);
    assert.strictEqual(r.status, 200, `Route ${p} returned ${r.status}`);
  }
  console.log('✓ 6. Compiled Angular 19 (/erp/) & Command Center (/portal) serving cleanly');
  console.log('=== ALL KAUSHIKEGY CI/CD SECURITY & INTEGRATION CHECKS PASSED 100% ===');
}

run().catch((err) => {
  console.error('KAUSHIKEGY VERIFICATION FAILED:', err);
  process.exit(1);
});
