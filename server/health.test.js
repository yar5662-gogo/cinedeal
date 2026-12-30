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
