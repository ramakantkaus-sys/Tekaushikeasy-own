const { withTransaction, query } = require('./pool');

const MIGRATIONS = [
  {
    version: '001',
    name: 'production_indexes_and_idempotency',
    async up(client) {
      await client.query(`
        CREATE TABLE IF NOT EXISTS idempotency_keys (
          key VARCHAR(160) PRIMARY KEY,
          user_id UUID,
          endpoint VARCHAR(200) NOT NULL,
          status_code INTEGER NOT NULL DEFAULT 200,
          response_json JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_payments_gateway_order ON payments(gateway_order_id);
        CREATE INDEX IF NOT EXISTS idx_payments_campus_date ON payments(campus_id, payment_date DESC);
        CREATE INDEX IF NOT EXISTS idx_students_campus ON students(campus_id);
        CREATE INDEX IF NOT EXISTS idx_auth_logs_created ON auth_logs(created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_generic_entities_lookup ON generic_entities(campus_id, entity_type, created_at DESC);
      `);
    }
  }
];

async function runMigrations() {
  await query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version VARCHAR(32) PRIMARY KEY,
      name VARCHAR(160) NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const appliedRes = await query('SELECT version FROM schema_migrations');
  const applied = new Set(appliedRes.rows.map((r) => r.version));

  for (const mig of MIGRATIONS) {
    if (applied.has(mig.version)) continue;
    await withTransaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(918273645)');
      const doubleCheck = await client.query('SELECT 1 FROM schema_migrations WHERE version = $1', [mig.version]);
      if (doubleCheck.rows.length > 0) return;
      await mig.up(client);
      await client.query('INSERT INTO schema_migrations (version, name) VALUES ($1, $2)', [mig.version, mig.name]);
    });
  }
}

module.exports = { runMigrations, MIGRATIONS };
