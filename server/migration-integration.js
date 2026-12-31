// Disposable empty cluster only. See MIGRATIONS.md.
const {Client}=require('pg'),a=require('node:assert/strict'),{files,migrate}=require('./migrate');
const password=process.env.CINEDEAL_TEST_PASSWORD;
const conn=(user='postgres',database='postgres')=>new Client({user,database,password,host:'127.0.0.1',port:55829});
async function check(){
 a.match(password || '',/^[a-f0-9]{64}$/);
 const root=conn();await root.connect();
 await root.query("create role cinedeal_migrator login password '"+password+"'");
 await root.query('create database cinedeal_dev owner cinedeal_migrator');
 await a.rejects(migrate(root,'status'),/Unexpected/);
 await root.end();
 const db=conn('cinedeal_migrator','cinedeal_dev'),other=conn('cinedeal_migrator','cinedeal_dev');
 await db.connect();await other.connect();
 const run=(...args)=>migrate(db,...args);
 a.deepEqual(await run('status'),['001_core pending']);
 const fail=[...files(),{id:'002_test',up:'SELECT 1/0',hash:'x'}];
 await a.rejects(run('up',undefined,fail),/division by zero/);
 a.equal((await db.query("select to_regnamespace('cinedeal') as n")).rows[0].n,null);
 console.log('PASS identity, status, failed batch rollback');
 const changes=await Promise.all([run('up'),migrate(other,'up')]);
 a.equal(changes.flat().length,1);
 a.deepEqual(await run('up'),[]);
 a.deepEqual(await run('status'),['001_core applied']);
 await a.rejects(run('up',undefined,[{...files()[0],hash:'wrong'}]),/mismatch/);
 await a.rejects(run('down','002_test'),/latest/);
 await run('down','001_core');
 a.deepEqual(await run('status'),['001_core pending']);
 await run('up');
 console.log('PASS concurrency, idempotence, checksum, target, down, reapply');
 await db.query("insert into cinedeal.banks(code,name) values ('demo','demo')");
 await a.rejects(run('down','001_core'),{code:'CD001'});
 a.deepEqual(await run('status'),['001_core applied']);
 a.equal((await db.query('select * from cinedeal.banks')).rowCount,1);
 console.log('PASS nonempty rollback refused; data and ledger intact');
 await db.end(); await other.end();
}
if (require.main === module) check().catch(e=>{console.error(e.code,e.message.replaceAll(password,'***'));process.exit(1)})
