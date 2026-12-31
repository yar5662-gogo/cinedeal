// Run node --test seed-integration.js once per disposable, empty PostgreSQL 18
// cluster on 127.0.0.1:55839 with btree_gist available. Set CINEDEAL_TEST_PASSWORD
// to its disposable postgres password (64 random lowercase hex digits).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {Client} = require('pg');
const {migrate} = require('./migrate');
const {seed} = require('./seed');
const data = require('./seed.json');

test('M2-07 isolated seed lifecycle', async t => {
  const password = process.env.CINEDEAL_TEST_PASSWORD;
  if (!/^[a-f0-9]{64}$/.test(password) || process.env.RENDER || process.env.APP_ENV === 'staging')
    throw Error('Disposable local cluster and test password required');
  const connect = (user,database) => new Client({
    user,database,password,host:'127.0.0.1',port:55839,connectionTimeoutMillis:5000
  });
  const admin = connect('postgres','postgres');
  await admin.connect();
  try {
    const result = await admin.query(`SELECT inet_server_port() port,
      EXISTS(SELECT FROM pg_database WHERE NOT datistemplate AND datname <> 'postgres') used,
      EXISTS(SELECT FROM pg_roles WHERE rolname='cinedeal_migrator') existing`);
    assert.deepEqual(result.rows,[{port:55839,used:false,existing:false}]);
    await admin.query("CREATE ROLE cinedeal_app LOGIN PASSWORD '"+password+"'");
    await admin.query("CREATE ROLE cinedeal_migrator LOGIN PASSWORD '"+password+"'");
    await admin.query('CREATE DATABASE cinedeal_dev OWNER cinedeal_migrator');
  } finally { await admin.end(); }

  const db = connect('cinedeal_migrator','cinedeal_dev');
  await db.connect();
  t.after(() => db.end());
  await migrate(db,'up');
  const snapshot = async () => {
    const state = {};
    for (const table of ['admin_users','cinemas','ticket_prices','deal_types','deals','deal_revisions'])
      state[table] = (await db.query('SELECT * FROM cinedeal.'+table+' ORDER BY id')).rows;
    return state;
  };
  await t.test('refuse nonempty baseline',async () => {
    await db.query("INSERT INTO cinedeal.banks(code,name) VALUES ('test','test')");
    await assert.rejects(seed(db),/Nonempty baseline: banks/);
    await db.query("DELETE FROM cinedeal.banks WHERE code='test'");
  });
  await t.test('rollback on sixth invalid price',async () => {
    const before = await snapshot();
    const price = data.deals[5][2];
    try {
      data.deals[5][2] = -1;
      await assert.rejects(seed(db),{code:'23514'});
    } finally { data.deals[5][2] = price; }
    assert.deepEqual(await snapshot(),before);
  });
  await t.test('first import with history',async () => {
    assert.equal(await seed(db),'Imported');
    const s = await snapshot();
    assert.equal(s.deals.length,11);
    assert.equal(s.deal_revisions.length,11);
    assert.equal(s.admin_users[0].is_active,false);
  });
  await t.test('application can read the public projections only',async () => {
    const {Pool}=require('pg');
    const {checkReads}=require('./reads');
    const pool=new Pool({user:'cinedeal_app',database:'cinedeal_dev',password,
      host:'127.0.0.1',port:55839,max:1});
    try {
      const counts=await checkReads(pool);
      assert.equal(counts.cinemas,4);
      const {rows:[today]}=await db.query(
        'SELECT count(*)::int n FROM cinedeal.visible_prices()');
      assert.equal(counts.deals,today.n);
      assert.equal(counts.types,today.n ? 4 : 0);
      for (const sql of ['SELECT * FROM cinedeal.admin_users LIMIT 0',
        'SELECT * FROM cinedeal.deals LIMIT 0',
        'SELECT * FROM cinedeal_meta.migrations LIMIT 0',
        'UPDATE cinedeal_api.cinemas SET name=name WHERE false']) {
        await assert.rejects(pool.query(sql),{code:'42501'});
      }
    } finally { await pool.end(); }
  });
  await t.test('repeat leaves records unchanged',async () => {
    const before = await snapshot();
    assert.equal(await seed(db),'Already seeded');
    assert.deepEqual(await snapshot(),before);
  });
  async function rejectsEdit() {
    const before = await snapshot();
    await assert.rejects(seed(db),{code:'ERR_ASSERTION'});
    assert.deepEqual(await snapshot(),before);
  }
  await t.test('preserve edited cinema',async () => {
    const original = data.cinemas.find(c=>c[0]==='top')[1];
    await db.query("UPDATE cinedeal.cinemas SET name='edited' WHERE code='top'");
    await rejectsEdit();
    await db.query("UPDATE cinedeal.cinemas SET name=$1 WHERE code='top'",[original]);
  });
  for (const field of ['starts_on','ends_on']) {
    await t.test('detect '+field+' even when all prices remain visible',async () => {
      await db.query(`BEGIN;
        UPDATE cinedeal.admin_users SET is_active=true;
        SELECT set_config('cinedeal.actor_id',id::text,true) FROM cinedeal.admin_users;
        UPDATE cinedeal.deals SET starts_on=NULL,ends_on=NULL;
        UPDATE cinedeal.deals SET ${field}=DATE '${field==='starts_on'?'2000-01-01':'9999-12-31'}'
          WHERE id=(SELECT min(id) FROM cinedeal.deals);
        SET CONSTRAINTS ALL IMMEDIATE;
        UPDATE cinedeal.admin_users SET is_active=false;
        COMMIT`);
      assert.equal((await db.query('SELECT * FROM cinedeal.visible_prices($1)',[data.date])).rowCount,11);
      await rejectsEdit();
    });
  }
});
