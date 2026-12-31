'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const app=require('./app');
const {runtime}=require('./runtime');
const {paths}=require('./openapi.json');
const {withRead}=require('./reads');
const {files}=require('./migrate');

// Run the actual view SELECT against statement-local fixtures. No DDL or seed edits.
async function checkVisibility(pool,t) {
  const sql=files().find(m=>m.id==='003_public_reads').up;
  const body=sql.match(/CREATE VIEW cinedeal_api\.deals\b[^;]*? AS\s+(SELECT[^;]+);/i)[1]
    .replace(/\bcinedeal\.(cinemas|deal_types|ticket_prices|deals)\b/g,'$1');
  assert.doesNotMatch(body,/\bcinedeal\./);
  const fixture=`WITH cinemas AS (
      SELECT 1 id,'demo' code,'Demo' name,'West' district,'台中市' city,$1::boolean is_active
    ), deal_types AS (
      SELECT 1 id,$2::text code,$3::boolean is_active
    ), ticket_prices AS (
      SELECT 1 cinema_id,'2d' ticket_format,300 original_price,current_date effective_from,NULL::date effective_to
    ), deals AS (
      SELECT 1 id,1 cinema_id,1 deal_type_id,'2d' ticket_format,'Demo' title,'Demo' conditions,
        $4::integer price,'all' day_type,'all' identity_type,'https://example.org' source_url,
        current_date checked_at,NULL::text validity_note,$5::text status,
        now()+$6::interval publish_at,NULL::date starts_on,current_date+$7::integer ends_on
    ) `;
  const cases=[
    ['draft',{status:'draft'}],['archived',{status:'archived'}],
    ['future publication',{delay:'1 day'}],['expired',{end:-1}],
    ['inactive cinema',{cinema:false}],['inactive type',{active:false}],
    ['credit',{type:'credit'}],['above full price',{price:301}]
  ];
  await withRead(pool,async query=>{
    async function run({cinema=true,type='student',active=true,price=250,status='approved',delay='0 days',end=0}){
      return (await query(fixture+body,[cinema,type,active,price,status,delay,end])).rows;
    }
    const visible=await run({});
    assert.equal(visible.length,1);
    assert.equal(visible[0].savings,50);
    assert.equal((await run({price:300}))[0].savings,0);
    for(const [name,change] of cases){
      await t.test('exclude '+name,async()=>assert.deepEqual(await run(change),[]));
    }
  });
}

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
  assert.deepEqual(await get('ready'),{status:'ready'});
  const types=await get('deal-types');
  const deals=await get('deals');
  await t.test('003 visibility and inclusive date/price boundaries',async sub=>{
    await checkVisibility(app.locals.dbPool,sub);
  });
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
