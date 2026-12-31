'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {files, config, migrate} = require('./migrate');

test('paired SQL files and stable checksums', () => {
  const list = files();
  assert.equal(list[0].id,'001_core');
  assert.deepEqual(list, files());
  for (const m of list) {
    assert.match(m.hash,/^[a-f0-9]{64}$/);
    for (const sql of [m.up,m.down])
      assert.doesNotMatch(sql,/^\s*(BEGIN|COMMIT|ROLLBACK)\s*;/im);
  }
});
test('local credentials are separate and staging is blocked', () => {
  assert.throws(()=>config({PGPASSWORD:'dummy'}));
  const env = {CINEDEAL_MIGRATION_PASSWORD:'dummy'};
  assert.throws(()=>config({...env, APP_ENV:'staging'}));
  assert.throws(()=>config({...env, RENDER:'true'}));
  assert.equal(config(env).user,'cinedeal_migrator');
});
test('invalid commands never query the database',async()=>{
  for(const args of [['reset'],['down'],['up','extra']])
    await assert.rejects(migrate(null,...args),/Use status/);
});
