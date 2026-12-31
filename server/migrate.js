'use strict';
const {checkTarget} = require('./staging-target');

const { readdirSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createHash } = require('node:crypto');
const { Client } = require('pg');
const { runtime } = require('./runtime');

function files(dir = join(__dirname, 'migrations')) {
  const names = readdirSync(dir).filter(n => /\.sql$/i.test(n)).sort();
  if (!names.length || names.length % 2) throw Error('Missing migration pair');
  const list = [];
  for (let i = 0; i < names.length; i += 2) {
    const id = names[i].split('.')[0];
    if (!/^\d{3}_[a-z][a-z0-9_]*$/.test(id) || Number(id.slice(0, 3)) !== list.length + 1 ||
        names[i] !== id + '.down.sql' || names[i+1] !== id + '.up.sql') {
      throw Error('Expected consecutive NNN_name.up/down.sql pairs');
    }
    const read = direction => {
      const sql = readFileSync(join(dir, id + '.' + direction + '.sql'), 'utf8').replaceAll('\r\n', '\n');
      if (!sql.trim()) throw Error('Empty ' + id);
      return sql;
    };
    const up = read('up'), down = read('down');
    const hash = createHash('sha256').update(up).update('\0').update(down).digest('hex');
    list.push({ id, up, down, hash });
  }
  return list;
}

function config(env) {
  if (runtime(env).staging || env.RENDER || !env.CINEDEAL_MIGRATION_PASSWORD?.trim())
    throw Error('Local only: supply CINEDEAL_MIGRATION_PASSWORD');
  return { host:'127.0.0.1', port:5432, database:'cinedeal_dev', user:'cinedeal_migrator',
    password:env.CINEDEAL_MIGRATION_PASSWORD, connectionTimeoutMillis:5000,
    application_name:'cinedeal-migrations' };
}

const ledger = 'cinedeal_meta.migrations';
async function migrate(client, mode, target, list = files(), staging = false) {
  if (staging && mode === 'down') throw Error('Staging rollback disabled');
  if (!['status','up','down'].includes(mode) || (mode === 'down' ? !target : target !== undefined))
    throw Error('Use status, up or down NNN_name');
  const query = (sql, params) => client.query(sql, params);
  await query(mode === 'status' ? 'BEGIN READ ONLY' : 'BEGIN');
  try {
    await query("SET LOCAL search_path=pg_catalog; SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='60s'");
    await query('SELECT pg_advisory_xact_lock(205, 1)');
    await checkTarget(client,staging);
    const { rows:[identity] } = await query("SELECT to_regclass('cinedeal_meta.migrations') IS NOT NULL AS ready");
    const done = identity.ready ? (await query('SELECT id,hash FROM '+ledger+' ORDER BY id')).rows : [];
    for (const [i, row] of done.entries()) {
      if (row.id !== list[i]?.id || row.hash !== list[i].hash)
        throw Error('Migration history mismatch: '+row.id);
    }
    const pending = list.slice(done.length);
    if (mode === 'up' && !identity.ready) {
      await query('CREATE SCHEMA cinedeal_meta; CREATE TABLE '+ledger+
        ' (id text PRIMARY KEY, hash text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
    }
    if (mode === 'up') {
      for (const m of pending) {
        await query('SET LOCAL search_path=pg_catalog,public');
        await query(m.up);
        await query('INSERT INTO '+ledger+' (id,hash) VALUES ($1,$2)', [m.id,m.hash]);
      }
    }
    if (mode === 'down') {
      if (done.at(-1)?.id !== target) throw Error('Specify the latest applied migration');
      await query(list[done.length-1].down);
      await query('DELETE FROM '+ledger+' WHERE id=$1',[target]);
    }
    await query('COMMIT');
    if (mode === 'status') return list.map((m,i)=>m.id+(i<done.length?' applied':' pending'));
    return mode === 'up' ? pending.map(m=>m.id+' applied') : [target+' reverted'];
  } catch (error) {
    await query('ROLLBACK').catch(()=>{});
    throw error;
  }
}

async function main(args) {
  if (args.length > 2) throw Error('Unexpected arguments');
  const client = new Client(config(process.env));
  try {
    await client.connect();
    const changes = await migrate(client,...args);
    console.log(changes.join('\n') || 'Already up to date');
  } finally { await client.end(); }
}
if (require.main === module) main(process.argv.slice(2)).catch(e=>{
  console.error(e.code === 'CD001' ? 'Refused: baseline contains data' : e.code || e.message);
  process.exitCode=1;
});
module.exports = { files, config, migrate };
