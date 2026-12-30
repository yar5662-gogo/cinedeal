'use strict';

const express = require('express');
const app = express();
app.disable('x-powered-by');

app.get('/api/v1/health', (_req, res) => {
  res.json({ service: 'cinedeal-api', status: 'ok' });
});

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const server = app.listen(port, '127.0.0.1', error => {
    if (error) {
      console.error('Server startup failed:', error.message);
      process.exitCode = 1;
      return;
    }
    console.log('http://127.0.0.1:' + server.address().port + '/api/v1/health');
  });
}

module.exports = app;
