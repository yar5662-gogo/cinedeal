'use strict';

const express = require('express');
const { runtime, databaseConfig } = require('./runtime');
const app = express();
app.disable('x-powered-by');

app.get('/api/v1/health', (_req, res) => {
  res.json({ service: 'cinedeal-api', status: 'ok' });
});

const { createPool, checkDatabase } = require('./database');
const { withRead, checkReads } = require('./reads');

app.get('/api/v1/ready', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    app.locals.dbPool ??= createPool();
    await checkReads(app.locals.dbPool, {probeOnly:true});
    return res.json({status:'ready'});
  } catch {
    return res.status(503).json({status:'unavailable'});
  }
});

const { parseDeals, listDeals } = require('./deals');

function publicRead(parse, read) {
  return async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const options = parse(req.url);
    if (!options || req.headers['transfer-encoding'] ||
        Number(req.headers['content-length'] || 0) > 0) {
      return res.status(400).json({ error: { code: 'INVALID_QUERY', message: '查詢參數不符合規格。' } });
    }
    let connected = false;
    try {
      app.locals.dbPool ??= createPool();
      const result = await withRead(app.locals.dbPool, async query => {
        connected = true;
        return read(query, options);
      });
      return res.json(result);
    } catch (error) {
      if (!connected || /^(08|57P0|57014|55P03|53300|ECONN|ETIMEDOUT|EPIPE)/.test(error.code || '') ||
          /^(Query read timeout|Connection terminated)/.test(error.message || '')) {
        return res.status(503).json({ error: { code: 'SERVICE_UNAVAILABLE', message: '資料庫暫時無法連線。' } });
      }
      return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: '系統暫時無法完成查詢。' } });
    }
  };
}

function directory(sql) {
  return publicRead(url => !/\?./.test(url), async query => ({ data: (await query(sql)).rows }));
}

app.get('/api/v1/deals', publicRead(parseDeals, listDeals));
app.get('/api/v1/cinemas', directory(
  'SELECT code, name, brand, city, district FROM cinedeal_api.cinemas ORDER BY code'
));
app.get('/api/v1/deal-types', directory(
  'SELECT code, name FROM cinedeal_api.deal_types ORDER BY sort_order, code'
));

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
  const shutdown = () => server.close(async () => {
    try { await app.locals.dbPool?.end(); } catch { process.exitCode = 1; }
  });
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

module.exports = app;
