'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {parseDeals, listDeals} = require('./deals');
const examples = require('./openapi.json').paths['/api/v1/deals'].get
  .responses[200].content['application/json'].examples;

test('default page returns all public fields with numeric ID ordering', async () => {
  const calls = [];
  const result = await listDeals(async (sql, args) => {
    calls.push([sql,args]);
    return {rows: calls.length === 1 ? [{total:2}] : examples.cinema.value.data};
  }, parseDeals('/api/v1/deals?cinema=ucc'));
  assert.deepEqual(result,examples.cinema.value);
  assert.deepEqual(calls[0][1],[400,'ucc']);
  assert.deepEqual(calls[1][1],[400,'ucc',20,0]);
  assert.match(calls[1][0],/ORDER BY price ASC, d.id ASC/);
});

test('unknown, blank, repeated and invalid values are rejected', () => {
  for (const input of ['card=none','cinema=','type=%20','page=1&page=2','page=0',
    'pageSize=101','budget=155','budget=1e2','day=other','sort=constructor','identity=staff',
    'district=%E5%8C','cinema=%ZZ','type=%00','?budget=300','budget=300&%62udget=310']) {
    assert.equal(parseDeals('?'+input),null,input);
  }
});

test('budget accepts every slider step, including both endpoints',()=>{
  for(let n=149;n<=401;n++) {
    const parsed=parseDeals('?budget='+n);
    if(n%10===0) assert.equal(parsed.budget,n);
    else assert.equal(parsed,null);
  }
});

test('empty and past-end pages keep distinct totals without a row query', async () => {
  for (const {summary,value} of [examples.empty,examples.pastEnd]) {
    const result=await listDeals(async sql=>{
      assert.match(sql,/^SELECT count/);
      return {rows:[{total:value.meta.total}]};
    },parseDeals(summary));
    assert.deepEqual(result,value);
  }
});

test('combined filters use bound values and pagination follows sorting', async () => {
  const opts=parseDeals('?district=West&cinema=ucc&type=student&identity=student&day=weekend&budget=150&sort=savings&pageSize=1&page=2');
  await listDeals(async (sql,args)=>{
    if (sql.startsWith('SELECT count')) return {rows:[{total:2}]};
    assert.deepEqual(args,[150,'West','ucc','student','weekend','student',1,1]);
    assert.doesNotMatch(sql,/West|ucc|student|weekend/);
    assert.match(sql,/ORDER BY savings DESC, price ASC, d.id ASC LIMIT/);
    return {rows:[]};
  },opts);
});
