'use strict';

const express = require('express');
const { runtime, databaseConfig } = require('./runtime');
const app = express();
app.disable('x-powered-by');

app.get('/api/v1/health', (_req, res) => {
  res.json({ service: 'cinedeal-api', status: 'ok' });
});

const { createPool, checkDatabase } = require('./database');

app.get('/api/v1/health/db', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    app.locals.dbPool ??= createPool();
    if (await checkDatabase(app.locals.dbPool)) {
      return res.json({ status: 'ok' });
    }
  } catch {
    // Keep connection errors and configuration out of public responses.
  }
  return res.status(503).json({ status: 'unavailable' });
});

if (require.main === module) {
  const { host, port, staging } = runtime();
  if (staging) databaseConfig();
  const server = app.listen(port, host, error => {
    if (error) {
      console.error('Server startup failed:', error.message);
      process.exitCode = 1;
      return;
    }
    console.log('http://' + host + ':' + server.address().port + '/api/v1/health');
  });
}

module.exports = app;
