'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {command,config,checkTarget} = require('./staging-target');
const {migrate} = require('./migrate');
const {seed} = require('./seed');
const staging = 'cinedeal_staging';
const user = 'cinedeal_migrator';
const env = {APP_ENV:'staging',CINEDEAL_STAGING_MIGRATION_PASSWORD:'test-only',
  CINEDEAL_STAGING_HOST:'ep-raspy-scene-bre4uksr.c-6.ap-southeast-1.aws.neon.tech'};

test('direct TLS connection uses only migration credentials',()=>{
  const c=config(env);
  assert.equal(c.database,staging);
  assert.equal(c.user,user);
  assert.equal(c.ssl.rejectUnauthorized,true);
  assert.equal(c.enableChannelBinding,true);
  assert.equal(c.port,5432);
});
test('reject foreign endpoints, pooled hosts, runtime credentials and implicit mode',()=>{
  for (const changes of [{APP_ENV:undefined},{APP_ENV:'local'},{RENDER:'true'},
    {CINEDEAL_STAGING_HOST:'127.0.0.1'},{CINEDEAL_STAGING_HOST:'ep-other.ap-southeast-1.aws.neon.tech'},
    {CINEDEAL_STAGING_HOST:env.CINEDEAL_STAGING_HOST.replace('.c-6','-pooler.c-6')},
    {NODE_TLS_REJECT_UNAUTHORIZED:'0'},{PGOPTIONS:'x'},{PGPASSWORD:'test-only'},
    {CINEDEAL_MIGRATION_PASSWORD:'test-only'},{CINEDEAL_STAGING_MIGRATION_PASSWORD:''}])
    assert.throws(()=>config({...env,...changes}));
});
test('write confirmation and no staging down',async()=>{
  assert.equal(command(['status']),'status');
  for (const m of ['up','seed']) assert.equal(command([m,staging]),m);
  for (const args of [[],['status','x'],['up'],['seed'],['up','cinedeal_dev'],['down',staging]])
    assert.throws(()=>command(args));
  await assert.rejects(migrate(null,'down','002_credit_code',[],true),/disabled/);
});
function mock(identity={},ok=true){
  const calls=[];
  return {calls,host:env.CINEDEAL_STAGING_HOST,port:5432,connection:{stream:{encrypted:true,authorized:true}},
    async query(sql){
      calls.push(sql);
      if(sql.includes('session_user')) return {rows:[{db:staging,usr:user,login:user,...identity}]};
      if(sql.includes('pg_roles')) return {rows:[{ok}]};
      return {rows:[{ready:false}]};
    }};
}
test('read-only status uses Taipei time and no writes',async()=>{
  const db=mock();
  assert.deepEqual(await migrate(db,'status',undefined,undefined,true),['001_core pending','002_credit_code pending','003_public_reads pending']);
  assert.equal(db.calls[0],'BEGIN READ ONLY');
  assert.ok(db.calls.includes("SET LOCAL TIME ZONE 'Asia/Taipei'"));
  assert.ok(!db.calls.some(s=>/^(CREATE|INSERT|UPDATE|DELETE)/.test(s)));
});
test('reject unverified transport and unexpected privileges',async()=>{
  const db=mock();
  db.connection.stream.authorized=false;
  await assert.rejects(checkTarget(db,true),/transport/);
  await assert.rejects(checkTarget(mock({},false),true),/privileges/);
});
test('both write paths roll back before DDL or DML on mismatched identity',async()=>{
  for(const identity of [{db:'cinedeal_dev'},{usr:'cinedeal_app'},{login:'neondb_owner'}]){
    for(const run of [db=>seed(db,true),db=>migrate(db,'up',undefined,undefined,true)]){
      const db=mock(identity);
      await assert.rejects(run(db),/Unexpected/);
      assert.equal(db.calls.at(-1),'ROLLBACK');
      assert.ok(!db.calls.some(s=>/^(CREATE|INSERT|UPDATE|DELETE|LOCK)/.test(s)));
    }
  }
});
