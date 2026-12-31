'use strict';
// Explicit opt-in: read the seeded local database through an ephemeral HTTP server.
const test = require('node:test');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const {runtime} = require('./runtime');
const seed = require('./seed.json');
const app = require('./app');

test('M3-06 local public deals match the seeded V1.0 rules', async t => {
  assert.equal(runtime().database, 'cinedeal_dev');
  const server = app.listen(0,'127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await app.locals.dbPool?.end();
  });
  await once(server,'listening');
  const url = 'http://127.0.0.1:'+server.address().port+'/api/v1/deals';
  async function get(params={}, status=200) {
    const query = typeof params==='string' ? params : new URLSearchParams(params).toString();
    const response = await fetch(url+'?'+query);
    assert.equal(response.status,status,query);
    return response.json();
  }
  const {data} = await get();
  const ids = new Map(data.map(row=>[row.cinema+'/'+row.type,row.id]));
  const expected = seed.deals.map(([cinema,type,price,title,condition,day,identity])=>{
    const [,cinemaName,,district,original,source]=seed.cinemas.find(c=>c[0]===cinema);
    const id=ids.get(cinema+'/'+type);
    assert.match(id,/^[1-9][0-9]*$/);
    return {id,cinema,cinemaName,district,type,title,condition,original,price,
      savings:original-price,day,identity,card:'none',source,checked:seed.date,validity:seed.note};
  });
  assert.equal(new Set(data.map(d=>d.id)).size,11);
  function sorted(rows,sort) {
    return rows.slice().sort((a,b)=>
      (sort==='savings' ? b.savings-a.savings : 0) ||
      (sort==='price-desc' ? b.price-a.price : a.price-b.price) ||
      Number(BigInt(a.id)-BigInt(b.id)));
  }
  assert.deepEqual(data,sorted(expected,'price-asc'));
  await t.test('all districts, cinemas, offer types, eligibility and price ceilings',async()=>{
    const cases=[{day:'weekday'},{day:'weekend'},{identity:'student'},{identity:'general'},
      {district:'西區',cinema:'top'},{cinema:'ucc',type:'morning'},
      {day:'weekday',identity:'general',budget:150},
      {district:'西屯區',cinema:'top',type:'student',day:'weekend',identity:'student',budget:330},
      {type:'all',district:'all',cinema:'all',day:'all',identity:'all'}];
    for(const key of ['district','cinema','type']) {
      for(const value of new Set(expected.map(d=>d[key]))) cases.push({[key]:value});
    }
    for(let budget=150;budget<=400;budget+=10) cases.push({budget});
    for(const options of cases) {
      const matches=expected.filter(row=>Object.entries(options).every(([key,value])=>{
        if(key==='budget') return row.price<=value;
        return value==='all'||row[key]===value||(['identity','day'].includes(key)&&row[key]==='all');
      }));
      const result=await get(options);
      assert.deepEqual(result.data,sorted(matches,'price-asc'),JSON.stringify(options));
      assert.equal(result.meta.total,matches.length);
    }
  });
  await t.test('all orders preserve ties and totals across pages',async()=>{
    for(const sort of ['price-asc','price-desc','savings']) {
      for(const pageSize of [1,3,20]) {
        const totalPages=Math.ceil(expected.length/pageSize);
        const rows=sorted(expected,sort);
        for(let page=1;page<=totalPages+1;page++) {
          const result=await get({sort,page,pageSize});
          assert.deepEqual(result.meta,{page,pageSize,total:rows.length,totalPages,sort});
          assert.deepEqual(result.data,rows.slice((page-1)*pageSize,page*pageSize));
        }
      }
    }
  });
  await t.test('invalid requests return the documented error',async()=>{
    for(const query of ['budget=155','budget=410','page=0','pageSize=101','sort=other',
      'day=holiday','identity=other','cards=a','district=%E5%8C','type=','type=a&type=b']) {
      assert.equal((await get(query,400)).error.code,'INVALID_QUERY');
    }
  });
});
