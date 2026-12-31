'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {withRead,checkReads}=require('./reads');
const {runtime}=require('./runtime');
function fixture(overrides={},ok=true) {
  const calls=[],released=[];
  const client={
    async query(sql,params) {
      calls.push([sql,params]);
      if(sql.includes('session_user')) return {rows:[{db:runtime().database,usr:'cinedeal_app',login:'cinedeal_app',ro:'on',...overrides}]};
      if(sql.includes('count(*)')) return {rows:[{cinemas:4,types:4,deals:11}]};
      return {rows:[{ok}]};
    },
    release(destroy){released.push(destroy);}
  };
  return {connect:async()=>client,calls,released};
}
test('check all three views on one read-only session',async()=>{
  const p=fixture();
  assert.deepEqual(await checkReads(p),{cinemas:4,types:4,deals:11});
  assert.match(p.calls[0][0],/REPEATABLE READ READ ONLY/);
  assert.equal(p.calls.filter(([s])=>s.includes('has_table_privilege')).length,3);
  assert.equal(p.calls.at(-1)[0],'ROLLBACK');
  assert.deepEqual(p.released,[false]);
});
test('reject wrong database, login, role or writable session before work',async()=>{
  for(const change of [{db:'wrong'},{login:'other'},{usr:'postgres'},{ro:'off'}]){
    const p=fixture(change);
    await assert.rejects(withRead(p,()=>assert.fail()),/Unexpected read session/);
    assert.deepEqual(p.released,[true]);
  }
});
test('reject unsafe privileges before reading rows',async()=>{
  const p=fixture({},false);
  await assert.rejects(checkReads(p),/privileges/);
  assert.ok(!p.calls.some(([s])=>s.includes('count(*)')));
});
test('preserve bound parameters and discard client after errors',async()=>{
  const p=fixture();
  await assert.rejects(withRead(p,async query=>{
    await query('SELECT $1::text',['ucc']);
    throw Error('timeout');
  }),/timeout/);
  assert.deepEqual(p.calls.at(-2),['SELECT $1::text',['ucc']]);
  assert.equal(p.calls.at(-1)[0],'ROLLBACK');
  assert.deepEqual(p.released,[true]);
});
