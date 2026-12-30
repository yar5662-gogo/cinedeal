'use strict';

const { readFileSync } = require('node:fs');
const { homedir } = require('node:os');
const { join } = require('node:path');
const { parseEnv } = require('node:util');

function parseLocalConfig(source) {
  const env = parseEnv(source);
  const expected = {
    PGHOST: '127.0.0.1', PGPORT: '5432',
    PGDATABASE: 'cinedeal_dev', PGUSER: 'cinedeal_app'
  };
  for (const [name, value] of Object.entries(expected)) {
    if (env[name] !== value) throw new Error('Check ' + name);
  }
  if (!env.PGPASSWORD?.trim()) throw new Error('Check PGPASSWORD');
  return {
    host: env.PGHOST, port: Number(env.PGPORT), database: env.PGDATABASE,
    user: env.PGUSER, password: env.PGPASSWORD
  };
}

function readLocalConfig() {
  const file = join(homedir(), '.cinedeal', '.env');
  return parseLocalConfig(readFileSync(file, 'utf8'));
}

if (require.main === module) {
  try {
    readLocalConfig();
    console.log('PASS: local config valid (database login not tested)');
  } catch (error) {
    console.error(/^Check PG[A-Z]+$/.test(error.message)
      ? error.message : 'Cannot read local .cinedeal/.env (use UTF-8)');
    process.exitCode = 1;
  }
}

module.exports = { readLocalConfig, parseLocalConfig };
