// Disposable empty cluster only. See MIGRATIONS.md.
'use strict';
const { Client } = require('pg');
const assert = require('node:assert/strict');
const { files, migrate } = require('./migrate');
const password = process.env.CINEDEAL_TEST_PASSWORD;
const connect = (user = 'cinedeal_migrator', database = 'cinedeal_dev') =>
  new Client({ user, database, password, host: '127.0.0.1', port: 55829 });

async function baseline(db, first) {
  const run = (mode, id) => migrate(db, mode, id, [first]);
  assert.deepEqual(await run('status'), [first.id + ' pending']);
  const broken = [first, { id: '002_failure', up: 'SELECT 1/0', hash: 'test' }];
  await assert.rejects(migrate(db, 'up', undefined, broken), { code: '22012' });
  const ns = await db.query("SELECT to_regnamespace('cinedeal') AS n");
  assert.equal(ns.rows[0].n, null);
  await run('up');
  await db.query("INSERT INTO cinedeal.banks(code,name) VALUES ('demo','demo')");
  await assert.rejects(run('down', first.id), { code: 'CD001' });
  assert.deepEqual(await run('status'), [first.id + ' applied']);
  const deleted = await db.query("DELETE FROM cinedeal.banks WHERE code='demo'");
  assert.equal(deleted.rowCount, 1);
  await run('down', first.id);
  assert.deepEqual(await run('status'), [first.id + ' pending']);
  console.log('PASS baseline: failed batch, data protection, empty rollback');
}

async function versions(db, other, list) {
  const expected = list.map(m => m.id + ' applied');
  const batches = await Promise.all([migrate(db, 'up'), migrate(other, 'up')]);
  assert.deepEqual(batches.flat(), expected);
  assert.equal(batches.filter(batch => batch.length).length, 1);
  assert.deepEqual(await migrate(db, 'up'), []);
  assert.deepEqual(await migrate(db, 'status'), expected);
  const edited = list.map(m => ({ ...m }));
  edited.at(-1).hash = 'changed';
  await assert.rejects(migrate(db, 'up', undefined, edited), /mismatch/);
  await assert.rejects(migrate(db, 'down', list[0].id), /latest/);
  const last = list.at(-1).id;
  assert.deepEqual(await migrate(db, 'down', last), [last + ' reverted']);
  assert.deepEqual(await migrate(db, 'status'), [...expected.slice(0,-1), last + ' pending']);
  assert.deepEqual(await migrate(db, 'up'), [last + ' applied']);
  assert.deepEqual(await migrate(db, 'status'), expected);
  console.log('PASS full chain: concurrency, checksums, latest-only rollback, reapply', last);
}

async function credit(db) {
  await db.query(`
    SET search_path = cinedeal, public;
    INSERT INTO deal_types(code,name) VALUES ('student','Student');
  `);
  const rename = (from, to) =>
    db.query('UPDATE deal_types SET code=$2 WHERE code=$1', [from, to]);
  // No existing credit row: a unique violation cannot mask a missing guard.
  await assert.rejects(rename('student','credit'), { code: 'CD002' });
  await db.query(`
    INSERT INTO cinemas(code,name,brand,city,district,official_url)
      VALUES ('demo','Demo','Demo','台中市','西區','https://example.org');
    INSERT INTO ticket_prices(cinema_id,original_price,effective_from,source_url,checked_at)
      SELECT id,200,DATE '2000-01-01',official_url,current_date FROM cinemas WHERE code='demo';
    INSERT INTO banks(code,name) VALUES ('demo','Demo');
    INSERT INTO credit_cards(bank_id,code,name)
      SELECT id,'demo','Demo' FROM banks WHERE code='demo';
    INSERT INTO admin_users(email,auth_subject) VALUES ('test@example.invalid','fixture');
    INSERT INTO deal_types(code,name) VALUES ('credit','Credit');
    BEGIN;
    SELECT set_config('cinedeal.actor_id',id::text,true) FROM admin_users WHERE auth_subject='fixture';
    WITH offer AS (
      INSERT INTO deals(cinema_id,deal_type_id,title,price,conditions,day_type,
        identity_type,source_url,checked_at,status,publish_at)
      SELECT c.id,t.id,'Demo',100,'Card','all','all',c.official_url,current_date,'approved',now()
      FROM cinemas c, deal_types t WHERE c.code='demo' AND t.code='credit'
      RETURNING id
    )
    INSERT INTO deal_credit_cards SELECT offer.id,cc.id FROM offer,credit_cards cc WHERE cc.code='demo';
    COMMIT;
  `);
  const visible = async () => (await db.query('SELECT * FROM visible_prices()')).rowCount;
  assert.equal(await visible(), 1);
  await db.query("UPDATE banks SET is_active=false WHERE code='demo'");
  assert.equal(await visible(), 0);
  await assert.rejects(rename('credit','bank_offer'), { code: 'CD002' });
  assert.equal(await visible(), 0);
  const changed = await db.query("UPDATE deal_types SET name='信用卡優惠' WHERE code='credit'");
  assert.equal(changed.rowCount, 1);
  assert.equal(await visible(), 0);
  await db.query("UPDATE banks SET is_active=true WHERE code='demo'");
  assert.equal(await visible(), 1);
  console.log('PASS credit: both directions blocked, label editable, eligibility 1/0/0/0/1');
}

async function check() {
  assert.match(password || '', /^[a-f0-9]{64}$/);
  const root = connect('postgres', 'postgres');
  const db = connect(), other = connect();
  try {
    await root.connect();
    await root.query("CREATE ROLE cinedeal_app LOGIN PASSWORD '" + password + "'");
    await root.query("CREATE ROLE cinedeal_migrator LOGIN PASSWORD '" + password + "'");
    await root.query('CREATE DATABASE cinedeal_dev OWNER cinedeal_migrator');
    await assert.rejects(migrate(root, 'status'), /Unexpected/);
    await db.connect();
    await other.connect();
    const list = files();
    await baseline(db, list[0]);
    await versions(db, other, list);
    await credit(db);
  } finally {
    await Promise.all([root.end(), db.end(), other.end()]);
  }
}

if (require.main === module) check().catch(e => {
  console.error('Integration test failed', e.code || e.name, e.stack?.split('\n').find(s => s.includes('migration-integration.js')));
  process.exitCode = 1;
});
