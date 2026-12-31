'use strict';
const {Client} = require('pg');
const {config,command} = require('./staging-target');
const {migrate} = require('./migrate');
const {seed} = require('./seed');

const {verify} = require('./verify');

async function run(args) {
  const mode = command(args);
  const db = new Client(config(process.env));
  try {
    await db.connect();
    if (mode === 'verify') return await verify(db);
    if (mode === 'seed') return await seed(db,true);
    const changes = await migrate(db,mode,undefined,undefined,true);
    return changes.join('\n') || 'Already up to date';
  } finally { await db.end(); }
}
if (require.main === module) run(process.argv.slice(2)).then(console.log).catch(err=>{
  console.error('Staging failed:',err.code || 'check target, privileges, migration history and arguments');
  process.exitCode=1;
});
