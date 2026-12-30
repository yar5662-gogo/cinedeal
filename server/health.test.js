'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const app = require('./app');

test('GET /api/v1/health returns the CineDeal service status', async t => {
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/v1/health');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { service: 'cinedeal-api', status: 'ok' });
});

const { runtime, databaseConfig } = require('./runtime');
const { checkDatabase } = require('./database');
const stagingEnv = {
  APP_ENV: 'staging', PORT: '12345',
  PGHOST: 'ep-example-pooler.ap-southeast-1.aws.neon.tech',
  PGPASSWORD: 'mock-only'
};

test('local and staging have separate listeners and databases', () => {
  assert.equal(runtime({}).host, '127.0.0.1');
  assert.equal(runtime({}).database, 'cinedeal_dev');
  assert.equal(runtime(stagingEnv).host, '0.0.0.0');
  assert.equal(runtime(stagingEnv).port, 12345);
  assert.throws(() => runtime({ RENDER: 'true' }));
  assert.throws(() => runtime({ PORT: 'invalid' }));
});

test('staging requires a Neon host, TLS and application credentials', () => {
  const config = databaseConfig(stagingEnv);
  assert.equal(config.database, 'cinedeal_staging');
  assert.equal(config.ssl.rejectUnauthorized, true);
  for (const override of [{ PGHOST: 'localhost' }, { PGPASSWORD: '' },
    { PGUSER: 'neondb_owner' }, { PGDATABASE: 'cinedeal_dev' }]) {
    assert.throws(() => databaseConfig({ ...stagingEnv, ...override }));
  }
});

test('staging rejects local databases and owner connections', async () => {
  const verify = (db, role_name) => checkDatabase({
    query: async () => ({ rows: [{ db, role_name }] })
  }, runtime(stagingEnv).database);
  assert.equal(await verify('cinedeal_staging', 'cinedeal_app'), true);
  assert.equal(await verify('cinedeal_dev', 'cinedeal_app'), false);
  assert.equal(await verify('cinedeal_staging', 'neondb_owner'), false);
});
