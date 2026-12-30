'use strict';

const { readLocalConfig } = require('./db-config');

function runtime(env = process.env) {
  const mode = env.APP_ENV ?? 'local';
  if (!['local', 'staging'].includes(mode) || (env.RENDER === 'true' && mode !== 'staging')) {
    throw new Error('Check APP_ENV: use staging on Render');
  }
  const staging = mode === 'staging';
  const port = Number(env.PORT ?? (staging ? 10000 : 3000));
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Check PORT');
  return {
    staging, port, host: staging ? '0.0.0.0' : '127.0.0.1',
    database: staging ? 'cinedeal_staging' : 'cinedeal_dev'
  };
}

function databaseConfig(env = process.env) {
  const { staging, database } = runtime(env);
  if (!staging) return readLocalConfig();
  const host = env.PGHOST;
  if (!/^ep-[a-z0-9-]+\.(?:[a-z0-9-]+\.)*ap-southeast-1\.aws\.neon\.tech$/i.test(host || '')) {
    throw new Error('Check PGHOST');
  }
  if (!env.PGPASSWORD?.trim()) throw new Error('Check PGPASSWORD');
  if (env.PGDATABASE && env.PGDATABASE !== database) throw new Error('Check PGDATABASE');
  if (env.PGUSER && env.PGUSER !== 'cinedeal_app') throw new Error('Check PGUSER');
  return {
    host, port: 5432, user: 'cinedeal_app', database, password: env.PGPASSWORD,
    ssl: { rejectUnauthorized: true }, enableChannelBinding: true
  };
}

module.exports = { runtime, databaseConfig };
