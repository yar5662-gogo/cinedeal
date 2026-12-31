'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const app=require('./app');
const {runtime}=require('./runtime');
const {paths}=require('./openapi.json');

test('M3-07 local public API with a shared PostgreSQL pool',async t=>{
  assert.equal(runtime().database,'cinedeal_dev');
  const server=app.listen(0,'127.0.0.1');
  t.after(async()=>{
    await new Promise(resolve=>server.close(resolve));
    await app.locals.dbPool?.end();
  });
  await once(server,'listening');
  async function get(path,status=200){
    const res=await fetch('http://127.0.0.1:'+server.address().port+'/api/v1/'+path,
      {signal:AbortSignal.timeout(15000)});
    assert.equal(res.status,status,path);
    assert.match(res.headers.get('content-type'),/^application\/json/);
    assert.equal(res.headers.get('cache-control'),'no-store');
    return res.json();
  }
  const cinemas=await get('cinemas');
  const types=await get('deal-types');
  const deals=await get('deals');
  await t.test('directory codes resolve every card and match the M3-02 contract',()=>{
    for(const [name,body] of [['cinemas',cinemas],['deal-types',types]]){
      assert.deepEqual(body,paths['/api/v1/'+name].get.responses[200].content['application/json'].example);
    }
    assert.equal(deals.data.length,11);
    for(const row of deals.data){
      const cinema=cinemas.data.find(c=>c.code===row.cinema);
      assert.equal(cinema.name,row.cinemaName);
      assert.equal(cinema.district,row.district);
      assert.ok(types.data.some(type=>type.code===row.type));
      assert.equal(row.savings,row.original-row.price);
    }
  });
  await t.test('30 concurrent mixed requests preserve filters and release the pool',async()=>{
    const cases=[
      ['cinemas',cinemas],['deal-types',types],['deals',deals],
      ['deals?cinema=ucc',deals.data.filter(d=>d.cinema==='ucc')],
      ['deals?budget=300',deals.data.filter(d=>d.price<=300)],
      ['deals?type=morning&cinema=ucc',[]]
    ];
    await Promise.all(Array.from({length:30},async(_,i)=>{
      const [path,expected]=cases[i%cases.length];
      const body=await get(path);
      if(Array.isArray(expected)){
        assert.deepEqual(body.data,expected);
        assert.equal(body.meta.total,expected.length);
      } else assert.deepEqual(body,expected);
    }));
    assert.deepEqual(await get('health/db'),{status:'ok'});
    const pool=app.locals.dbPool;
    assert.equal(pool.waitingCount,0);
    assert.equal(pool.idleCount,pool.totalCount);
    assert.ok(pool.totalCount<=5);
  });
});
