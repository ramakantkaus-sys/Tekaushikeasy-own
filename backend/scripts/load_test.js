const assert = require('assert');

const BASE = process.env.TEST_BASE_URL || 'http://127.0.0.1:8080';

async function burst(method, path, count = 40, token = '') {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const started = Date.now();
  const statuses = await Promise.all(
    Array.from({ length: count }, () =>
      fetch(`${BASE}${path}`, {
        method,
        headers,
        body: method === 'POST' ? '{}' : undefined
      }).then(r => r.status)
    )
  );
  const ms = Date.now() - started;
  const errs = statuses.filter(s => s >= 500 || s === 404);
  assert.strictEqual(errs.length, 0, `${method} ${path} returned unexpected errors: ${JSON.stringify(errs)}`);
  return { route: `${method} ${path}`, count, ms, avgMs: Math.round((ms / count) * 100) / 100 };
}

async function run() {
  console.log('=== Kaushikegy PostgreSQL Concurrency Load Test ===');
  const login = await fetch(`${BASE}/api/v1/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ Username: 'admin', Password: process.env.ADMIN_PASS || 'admin123' })
  }).then(r => r.json());
  const token = login.access_token;

  const res = [
    await burst('GET', '/health', 40),
    await burst('GET', '/readyz', 40),
    await burst('POST', '/api/v1/course/list', 30, token),
    await burst('GET', '/api/v1/crm-admission-stage', 25, token)
  ];
  console.log('Concurrent Burst Latency:', JSON.stringify(res));
  console.log('✓ Concurrency benchmark passed with 0 server errors');
}

run().catch((err) => {
  console.error('LOAD TEST FAILED:', err);
  process.exit(1);
});
