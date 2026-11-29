const { Pool } = require('pg');
const config = require('../config/env');

const pool = new Pool(config.pg);

pool.on('error', (err) => {
  console.error('[PostgreSQL Pool Error]', err.message);
});

async function query(text, params = []) {
  return pool.query(text, params);
}

async function queryOne(text, params = []) {
  const res = await pool.query(text, params);
  return res.rows[0] || null;
}

async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  pool,
  query,
  queryOne,
  withTransaction
};
