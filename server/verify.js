'use strict';
const {deepStrictEqual: equal} = require('node:assert');
const {checkTarget} = require('./staging-target');
const {files} = require('./migrate');
const {verifySeed} = require('./seed');
const {cinemas,deals,date} = require('./seed.json');

async function verify(db) {
  const rows = async (sql,args) => (await db.query(sql,args)).rows;
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    await db.query("SET LOCAL search_path=pg_catalog,cinedeal; SET LOCAL statement_timeout='20s'");
    await checkTarget(db,true);
    equal(await rows('SHOW transaction_read_only'),[{transaction_read_only:'on'}]);
    equal(await rows('SELECT id,hash FROM cinedeal_meta.migrations ORDER BY id'),
      files().map(({id,hash})=>({id,hash})));
    await verifySeed(rows);
    const keys = await rows("SELECT convalidated FROM pg_constraint WHERE connamespace='cinedeal'::regnamespace AND contype='f'");
    equal(keys.length,8);
    equal(keys.every(k=>k.convalidated),true);
    const expected = deals.map(([cinema,type,price])=>{
      const original = cinemas.find(c=>c[0]===cinema)[4];
      return JSON.stringify([cinema,type,original,price,original-price]);
    }).sort();
    for (const day of [date,null]) {
      const prices = await rows(
        'SELECT json_build_array(c.code,t.code,v.original,v.price,v.savings) item '+
        'FROM visible_prices(coalesce($1::date,current_date)) v JOIN deals d ON d.id=v.deal_id '+
        'JOIN cinemas c ON c.id=d.cinema_id JOIN deal_types t ON t.id=d.deal_type_id',[day]);
      equal(prices.map(r=>JSON.stringify(r.item)).sort(),expected);
    }
    return 'PASS STEP 07 | seed, audit, 8 validated FKs, 11 visible deals on seed date and Taipei today';
  } finally {
    await db.query('ROLLBACK');
  }
}
module.exports = {verify};
