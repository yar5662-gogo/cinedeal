'use strict';
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const app=require('./app');
const {runtime}=require('./runtime');
const {paths}=require('./openapi.json');
let server,base;
before(async()=>{
  server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  base='http://127.0.0.1:'+server.address().port;
});
after(()=>{
  delete app.locals.dbPool;
  server.close();
});

for(const [path,operation] of Object.entries(paths)) {
  const errorBody=status=>operation.get.responses[status].content['application/json'].example;
  test(path+' validates before connecting and hides connection failures',async()=>{
    let attempts=0;
    app.locals.dbPool={connect(){attempts++; throw Error('private configuration');}};
    for(const status of [400,503]){
      const res=await fetch(base+path+(status===400?'?unknown=yes':''));
      assert.equal(res.status,status);
      assert.deepEqual(await res.json(),errorBody(status));
      assert.equal(attempts,status===400?0:1);
    }
  });
  test(path+' discards failed sessions and recovers on the next request',async()=>{
    const released=[];
    let fault;
    app.locals.dbPool={async connect(){
      return {
        async query(sql){
          if(sql.includes('session_user')) return {rows:[{db:runtime().database,usr:'cinedeal_app',login:'cinedeal_app',ro:'on'}]};
          if(sql.startsWith('SELECT')){
            if(fault) throw fault;
            return {rows:sql.includes('count(')?[{total:0}]:[]};
          }
        },
        release(discard){released.push(discard);}
      };
    }};
    for(const [code,status] of [['55P03',503],['57014',503],['ECONNRESET',503],['53300',503],['42703',500],[null,503]]) {
      fault=Object.assign(Error(code?'private query details':'Connection terminated unexpectedly'),{code});
      const res=await fetch(base+path);
      assert.equal(res.status,status);
      assert.equal(res.headers.get('cache-control'),'no-store');
      assert.deepEqual(await res.json(),errorBody(status));
      assert.deepEqual(released.splice(0),[true]);
      fault=null;
      const retry=await fetch(base+path);
      assert.equal(retry.status,200);
      assert.deepEqual((await retry.json()).data,[]);
      assert.deepEqual(released.splice(0),[false]);
    }
  });
}
