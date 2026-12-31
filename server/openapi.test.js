'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const spec = require('./openapi.json');
const seed = require('./seed.json');
const get = name => spec.paths['/api/v1/'+name].get;
const media = name => get(name).responses[200].content['application/json'];

function check(schema,value) {
  if (schema.$ref) return check(spec.components.schemas[schema.$ref.split('/').pop()],value);
  if (schema.enum) assert.ok(schema.enum.includes(value));
  if (schema.type==='object') {
    assert.deepEqual(Object.keys(value).sort(),[...schema.required].sort());
    for (const key of schema.required) check(schema.properties[key],value[key]);
  } else if (schema.type==='array') {
    assert.ok(Array.isArray(value));
    value.forEach(v=>check(schema.items,v));
  } else if (schema.type==='integer') {
    assert.ok(Number.isInteger(value) && value>=schema.minimum && value<=(schema.maximum??Infinity));
    if (schema.multipleOf) assert.equal(value%schema.multipleOf,0);
  } else {
    assert.equal(typeof value,'string');
    assert.ok(value.length>=(schema.minLength??0));
    if (schema.pattern) assert.match(value,new RegExp(schema.pattern));
    if (schema.format==='date') assert.equal(new Date(value).toISOString().slice(0,10),value);
    if (schema.format==='uri') assert.equal(new URL(value).protocol,'https:');
  }
}

test('public contract: success and error examples match declared fields',()=>{
  let count=0;
  for (const {get:op} of Object.values(spec.paths)) {
    assert.deepEqual(Object.keys(op.responses),['200','400','500','503']);
    for (const response of Object.values(op.responses)) {
      const m=response.content['application/json'];
      const values=m.examples?Object.values(m.examples).map(e=>e.value):[m.example];
      for (const v of values) { check(m.schema,v); count++; }
    }
  }
  assert.equal(count,14);
});

test('filter defaults and budget limits',()=>{
  const params=get('deals').parameters;
  assert.deepEqual(Object.fromEntries(params.map(p=>[p.name,p.schema.default])),
    {district:'all',cinema:'all',type:'all',day:'all',identity:'all',budget:400,sort:'price-asc',page:1,pageSize:20});
  for (const p of params) check(p.schema,p.schema.default);
  const budget=params.find(p=>p.name==='budget').schema;
  check(budget,150);
  for(const invalid of [140,155,410]) assert.throws(()=>check(budget,invalid));
});

test('fixture: only available offer types and cinemas appear',()=>{
  assert.deepEqual(media('deal-types').example.data,seed.types.filter(([c])=>seed.deals.some(d=>d[1]===c)).map(([code,name])=>({code,name})));
  assert.deepEqual(media('cinemas').example.data,seed.cinemas.map(([code,name,brand,district])=>({code,name,brand,district,city:'\u53f0\u4e2d\u5e02'})).sort((a,b)=>a.code.localeCompare(b.code)));
});

test('examples distinguish zero matches from a page past the end',()=>{
  const {cinema,empty,pastEnd}=media('deals').examples;
  const ucc=seed.deals.filter(d=>d[0]==='ucc');
  assert.equal(cinema.value.data.length,ucc.length);
  const [,cinemaName,,district,original,source]=seed.cinemas.find(c=>c[0]==='ucc');
  for (const [i,{id,...row}] of cinema.value.data.entries()) {
    const [cinema,type,price,title,condition,day,identity]=ucc[i];
    assert.deepEqual(row,{cinema,type,price,title,condition,day,identity,original,savings:original-price,cinemaName,district,source,checked:seed.date,validity:seed.note,card:'none'});
  }
  assert.equal(empty.value.meta.total,ucc.filter(d=>d[1]==='morning').length);
  assert.equal(pastEnd.value.meta.total,ucc.length);
  for (const {value:{data,meta}} of [cinema,empty,pastEnd]) {
    assert.equal(meta.totalPages,Math.ceil(meta.total/meta.pageSize));
    assert.equal(data.length,Math.max(0,Math.min(meta.pageSize,meta.total-(meta.page-1)*meta.pageSize)));
  }
});
