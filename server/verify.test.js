'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {verify} = require('./verify');
const {command} = require('./staging-target');
const {files} = require('./migrate');
const {date,note,cinemas,types,deals} = require('./seed.json');

function fixture(fault) {
  const calls=[], days=[], user='cinedeal_migrator';
  const source=c=>cinemas.find(x=>x[0]===c);
  const items=list=>list.map(item=>({item}));
  function reply(sql,args) {
    if (/^(BEGIN|SET|ROLLBACK)/.test(sql)) return [];
    if (sql.includes('session_user')) return [{db:fault==='target'?'other':'cinedeal_staging',usr:user,login:user}];
    if (sql.includes('pg_roles')) return [{ok:true}];
    if (sql.startsWith('SHOW')) return [{transaction_read_only:'on'}];
    if (sql.includes('meta.migrations')) return files().map(({id,hash})=>({id,hash:fault==='hash'?'bad':hash}));
    if (sql.includes('FROM cinemas')) return items(cinemas.map(([c,n,b,d,p,u])=>[c,n,b,d,'\u53f0\u4e2d\u5e02',true,u]));
    if (sql.includes('FROM ticket_prices')) return items(cinemas.map(([c,n,b,d,p,u])=>[c,p,'2d',date,null,date,u]));
    if (sql.includes('FROM deal_types')) return items(types.map((t,i)=>[...t,i+1,true]));
    if (sql.includes('FROM deals d')) return items(deals.map(d=>[...d,date,note,source(d[0])[5],fault==='status'?'draft':'approved','2d',null,null]));
    if (sql.includes('deal_revisions')) return [{n:fault==='audit'?10:11}];
    if (sql.includes('pg_constraint')) return Array(8).fill({convalidated:fault!=='fk'});
    if (sql.startsWith('SELECT * FROM visible_prices')) return deals;
    if (sql.includes('FROM visible_prices')) {
      days.push(args[0]);
      const data=deals.map(([c,t,p])=>[c,t,source(c)[4],p,source(c)[4]-p]);
      if (fault==='today' && args[0]===null) data[0][4]++;
      if (fault==='duplicate') data[0]=data[1];
      return items(data.reverse());
    }
    throw Error('Unexpected SQL');
  }
  return {calls,days,port:5432,host:'ep-raspy-scene-bre4uksr.c-6.ap-southeast-1.aws.neon.tech',
    connection:{stream:{encrypted:true,authorized:true}},
    async query(sql,args){ calls.push(sql); return {rows:reply(sql,args)}; }};
}

test('verify accepts no extra arguments and uses one read-only snapshot',async()=>{
  assert.equal(command(['verify']),'verify');
  assert.throws(()=>command(['verify','cinedeal_staging']));
  const db=fixture();
  assert.match(await verify(db),/^PASS STEP 07/);
  assert.deepEqual(db.days,[date,null]);
  assert.match(db.calls[0],/REPEATABLE READ READ ONLY/);
  assert.equal(db.calls.at(-1),'ROLLBACK');
  assert.ok(db.calls.every(s=>/^(BEGIN|SET LOCAL|SELECT|SHOW|ROLLBACK)/.test(s)));
});
for (const fault of ['target','hash','status','audit','fk','today','duplicate']) {
  test('verify rolls back on '+fault,async()=>{
    const db=fixture(fault);
    await assert.rejects(verify(db),fault==='target'?/Unexpected database/:{code:'ERR_ASSERTION'});
    assert.equal(db.calls.at(-1),'ROLLBACK');
    if(fault==='target') assert.ok(!db.calls.some(s=>s.includes('meta.migrations')));
  });
}
