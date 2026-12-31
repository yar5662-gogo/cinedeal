'use strict';
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const app = require('./app');
const {runtime} = require('./runtime');
const spec = require('./openapi.json');
let server, base;
before(async () => {
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port;
});
after(() => {
  delete app.locals.dbPool;
  server.close();
});

function pool(read) {
  return {async connect() {
    return {
      async query(sql) {
        if (sql.includes('session_user')) return {rows:[{
          db:runtime().database, usr:'cinedeal_app', login:'cinedeal_app', ro:'on'
        }]};
        if (sql.startsWith('SELECT')) return {rows:read(sql)};
      },
      release() {}
    };
  }};
}

for (const [path,source] of [
  ['/api/v1/cinemas','cinedeal_api.cinemas ORDER BY code'],
  ['/api/v1/deal-types','cinedeal_api.deal_types ORDER BY sort_order, code']
]) {
  const example = status => spec.paths[path].get.responses[status].content['application/json'].example;
  async function check(status, suffix='', body=example(status)) {
    const res=await fetch(base+path+suffix);
    assert.equal(res.status,status);
    assert.equal(res.headers.get('cache-control'),'no-store');
    assert.deepEqual(await res.json(),body);
  }
  test(path+' returns public rows and empty lists',async()=>{
    app.locals.dbPool=pool(sql=>{
      assert.ok(sql.endsWith('FROM '+source));
      return example(200).data;
    });
    await check(200);
    app.locals.dbPool=pool(()=>[]);
    await check(200,'',{data:[]});
  });
  test(path+' rejects parameters before opening a connection',async()=>{
    let calls=0;
    app.locals.dbPool={connect(){ calls++; throw Error('unexpected'); }};
    await check(400,'?page=1');
    await check(400,'?x=&x=1');
    assert.equal(calls,0);
  });
  test(path+' sanitizes connection and query failures',async()=>{
    app.locals.dbPool={connect(){ throw Error('sensitive connection details'); }};
    await check(503);
    app.locals.dbPool=pool(()=>{throw Object.assign(Error('timeout'),{code:'57014'});});
    await check(503);
    app.locals.dbPool=pool(()=>{throw Error('sensitive SQL');});
    await check(500);
  });
}
