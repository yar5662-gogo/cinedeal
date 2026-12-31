'use strict';
const {Client} = require('pg');
const {files,config} = require('./migrate');
const {deepStrictEqual: equal} = require('node:assert');
const {date,note,cinemas,types,deals} = require('./seed.json');
const actor = 'internal:seed:m2-07';
const city = '\u53f0\u4e2d\u5e02';

async function seed(db) {
  const rows = async (sql,args) => (await db.query(sql,args)).rows;
  await db.query('BEGIN');
  try {
    await db.query("SET LOCAL search_path=pg_catalog,cinedeal; SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='30s'");
    await rows('SELECT pg_advisory_xact_lock(205,1)');
    equal(await rows("SELECT current_database() db,current_user usr,inet_server_addr()='127.0.0.1'::inet local_ip"),
      [{db:'cinedeal_dev',usr:'cinedeal_migrator',local_ip:true}]);
    equal(await rows('SELECT id,hash FROM cinedeal_meta.migrations ORDER BY id'),files().map(({id,hash})=>({id,hash})));
    await db.query('LOCK TABLE cinemas,ticket_prices,deal_types,deals,admin_users,deal_revisions,deal_credit_cards,banks,credit_cards IN SHARE ROW EXCLUSIVE MODE');
    const fresh = !(await rows('SELECT 1 FROM admin_users WHERE auth_subject=$1',[actor])).length;
    if (fresh) {
      for (const table of ['cinemas','ticket_prices','deal_types','deals','admin_users','deal_revisions','banks','credit_cards','deal_credit_cards']) {
        if ((await rows('SELECT 1 FROM '+table+' LIMIT 1')).length) throw Error('Nonempty baseline: '+table);
      }
      const [user] = await rows("INSERT INTO admin_users(email,auth_subject) VALUES ('seed@cinedeal.invalid',$1) RETURNING id",[actor]);
      await rows("SELECT set_config('cinedeal.actor_id',$1,true)",[user.id]);
      for (const [code,name,brand,district,price,url] of cinemas) {
        const [c] = await rows('INSERT INTO cinemas(code,name,brand,district,official_url,city) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',[code,name,brand,district,url,city]);
        await rows('INSERT INTO ticket_prices(cinema_id,original_price,effective_from,checked_at,source_url) VALUES ($1,$2,$3,$3,$4)',[c.id,price,date,url]);
      }
      for (const [i,[code,name]] of types.entries())
        await rows('INSERT INTO deal_types(code,name,sort_order) VALUES ($1,$2,$3)',[code,name,i+1]);
      for (const deal of deals) {
        await rows(`INSERT INTO deals(cinema_id,deal_type_id,price,title,conditions,day_type,identity_type,checked_at,validity_note,source_url,status,publish_at)
          SELECT c.id,t.id,$3,$4,$5,$6,$7,$8,$9,c.official_url,'approved',now()
          FROM cinemas c CROSS JOIN deal_types t WHERE c.code=$1 AND t.code=$2`,[...deal,date,note]);
      }
      await db.query('SET CONSTRAINTS ALL IMMEDIATE');
      await rows('UPDATE admin_users SET is_active=false WHERE id=$1',[user.id]);
    }
    // Verify business keys and source values even on a repeated run. Never overwrite edits.
    const check = async (sql,expected) => {
      const actual = (await rows(sql)).map(r=>JSON.stringify(r.item)).sort();
      equal(actual,expected.map(v=>JSON.stringify(v)).sort());
    };
    await check('SELECT json_build_array(code,name,brand,district,city,is_active,official_url) item FROM cinemas',
      cinemas.map(([c,n,b,d,p,u])=>[c,n,b,d,city,true,u]));
    await check('SELECT json_build_array(code,original_price,ticket_format,effective_from,effective_to,checked_at,source_url) item FROM ticket_prices JOIN cinemas ON cinemas.id=cinema_id',
      cinemas.map(([c,n,b,d,p,u])=>[c,p,'2d',date,null,date,u]));
    await check('SELECT json_build_array(code,name,sort_order,is_active) item FROM deal_types',types.map((t,i)=>[...t,i+1,true]));
    await check(`SELECT json_build_array(c.code,t.code,d.price,d.title,d.conditions,d.day_type,d.identity_type,d.checked_at,d.validity_note,d.source_url,d.status,d.ticket_format,d.starts_on,d.ends_on) item
      FROM deals d JOIN cinemas c ON c.id=d.cinema_id JOIN deal_types t ON t.id=d.deal_type_id`,
      deals.map(d=>[...d,date,note,cinemas.find(c=>c[0]===d[0])[5],'approved','2d',null,null]));
    const [audit] = await rows(`SELECT count(distinct r.deal_id)::int n FROM deal_revisions r JOIN admin_users a ON a.id=r.admin_user_id
      WHERE a.auth_subject=$1 AND NOT a.is_active AND r.action='create'`,[actor]);
    equal(audit.n,11);
    equal((await rows('SELECT * FROM visible_prices($1)',[date])).length,11);
    await db.query('COMMIT');
    return fresh?'Imported':'Already seeded';
  } catch(e) {
    await db.query('ROLLBACK');
    throw e;
  }
}
async function main(){
  const db = new Client(config(process.env));
  await db.connect();
  try { console.log(await seed(db),'| 4 cinemas, 4 prices, 5 types, 11 deals, 11 audited deals'); }
  finally { await db.end(); }
}
if(require.main===module) main().catch(e=>{ console.error(e.code||e.message); process.exitCode=1; });
module.exports={seed};
