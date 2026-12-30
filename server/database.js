'use strict';

const { Pool } = require('pg');
const { databaseConfig, runtime } = require('./runtime');

function createPool() {
  const pool = new Pool({
    ...databaseConfig(),
    application_name: 'cinedeal-api',
    max: 5,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    query_timeout: 5000
  });
  pool.on('error', () => console.error('Idle PostgreSQL connection failed'));
  return pool;
}

async function checkDatabase(pool, expected = runtime().database) {
  const { rows } = await pool.query(
    'SELECT current_database() AS db, current_user AS role_name'
  );
  return rows.length === 1 && rows[0].db === expected
    && rows[0].role_name === 'cinedeal_app';
}

async function runCheck() {
  const pool = createPool();
  try {
    if (!await checkDatabase(pool)) throw new Error('Unexpected database identity');
    console.log('PASS: database and role verified');
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  runCheck().catch(error => {
    const known = ['28P01', '3D000', 'ECONNREFUSED', 'ETIMEDOUT'];
    console.error('Database check failed:', known.includes(error.code) ? error.code : 'check database settings');
    process.exitCode = 1;
  });
}

module.exports = { createPool, checkDatabase };
