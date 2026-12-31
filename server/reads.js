'use strict';
const {createPool} = require('./database');
const {runtime} = require('./runtime');

async function withRead(pool,work,expected=runtime().database) {
  const client=await pool.connect();
  let discard=true;
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await client.query("SET LOCAL search_path=pg_catalog; SET LOCAL TIME ZONE 'Asia/Taipei'; SET LOCAL statement_timeout='4s'; SET LOCAL lock_timeout='2s'");
    const {rows:[identity]}=await client.query(
      "SELECT current_database() db, current_user usr, session_user login, current_setting('transaction_read_only') ro");
    if (identity?.db!==expected || identity.usr!=='cinedeal_app' ||
        identity.login!==identity.usr || identity.ro!=='on') throw Error('Unexpected read session');
    const result=await work((text,values)=>client.query(text,values));
    await client.query('ROLLBACK');
    discard=false;
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(()=>{});
    throw error;
  } finally {
    client.release(discard);
  }
}

async function checkReads(pool,{probeOnly=false}={}) {
  return withRead(pool,async query=>{
    const {rows:[role]}=await query(
      "SELECT has_schema_privilege('cinedeal_api','USAGE') AND NOT has_schema_privilege('cinedeal_api','CREATE') "+
      "AND NOT has_schema_privilege('cinedeal','USAGE,CREATE') AND NOT has_schema_privilege('cinedeal_meta','USAGE,CREATE') "+
      "AND NOT has_database_privilege(current_database(),'CREATE') AND NOT has_schema_privilege('public','CREATE') "+
      "AND NOT pg_has_role(current_user,'cinedeal_migrator','MEMBER') AS ok");
    if (!role?.ok) throw Error('Unexpected privileges');
    for (const name of ['cinemas','deal_types','deals']) {
      const {rows:[access]}=await query(
        "SELECT has_table_privilege($1::text,'SELECT') AND NOT has_table_privilege($1::text,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') "+
        "AND NOT has_any_column_privilege($1::text,'INSERT,UPDATE,REFERENCES') AS ok",
        ['cinedeal_api.'+name]);
      if (!access?.ok) throw Error('Unexpected view privileges');
    }
    if (probeOnly) {
      // Check required columns and read access without counting the entire catalogue.
      await query('SELECT code,name,brand,city,district FROM cinedeal_api.cinemas LIMIT 0');
      await query('SELECT code,name,sort_order FROM cinedeal_api.deal_types LIMIT 0');
      await query('SELECT id,cinema,cinema_name,district,type,title,conditions,original,price,savings,'+
        'day_type,identity_type,source_url,checked_at,validity_note FROM cinedeal_api.deals LIMIT 0');
      return;
    }
    const {rows:[counts]}=await query(
      'SELECT (SELECT count(*)::int FROM cinedeal_api.cinemas) cinemas, '+
      '(SELECT count(*)::int FROM cinedeal_api.deal_types) types, '+
      '(SELECT count(*)::int FROM cinedeal_api.deals) deals');
    return counts;
  });
}
async function main() {
  const pool=createPool();
  try { console.log('PASS read access',await checkReads(pool)); }
  finally { await pool.end(); }
}
if (require.main===module) main().catch(e=>{
  console.error('Read access check failed',e.code || 'check settings and privileges');
  process.exitCode=1;
});
module.exports={withRead,checkReads};
