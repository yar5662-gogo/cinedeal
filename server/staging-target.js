'use strict';
const {createHash} = require('node:crypto');
const database = 'cinedeal_staging';
const user = 'cinedeal_migrator';
// Direct endpoint for the staging branch. Review any endpoint rotation in Git.
const pin = 'b980c65bdde34bb232adaf870f533ad78e652f3da65484678ea7ce8db7664f09';
function config(env) {
  const host = env.CINEDEAL_STAGING_HOST;
  const password = env.CINEDEAL_STAGING_MIGRATION_PASSWORD;
  if (env.APP_ENV !== 'staging' || env.RENDER || env.RENDER_SERVICE_ID ||
      env.NODE_TLS_REJECT_UNAUTHORIZED === '0' || env.PGOPTIONS ||
      !host || createHash('sha256').update(host).digest('hex') !== pin ||
      !password?.trim() || password === env.PGPASSWORD || password === env.CINEDEAL_MIGRATION_PASSWORD)
    throw Error('Check staging host, mode and dedicated credentials');
  return {host, port:5432, database, user, password, ssl:{rejectUnauthorized:true},
    enableChannelBinding:true, connectionTimeoutMillis:15000, application_name:'cinedeal-staging-migration'};
}
function command(args) {
  const [mode,confirmation] = args;
  if ((['status','verify'].includes(mode) && args.length === 1) ||
      (['up','seed'].includes(mode) && args.length === 2 && confirmation === database)) return mode;
  throw Error('Use status, verify, up cinedeal_staging or seed cinedeal_staging');
}
async function checkTarget(client, staging) {
  const {rows:[r]} = await client.query(`SELECT current_database() db,current_user usr,session_user login,
    inet_server_addr()='127.0.0.1'::inet local_ip`);
  if (r.db !== (staging ? database : 'cinedeal_dev') || r.usr !== user || r.login !== user ||
      (!staging && !r.local_ip)) throw Error('Unexpected database or role');
  if (!staging) return;
  const stream = client.connection?.stream;
  if (!stream?.encrypted || !stream.authorized || client.port !== 5432 ||
      createHash('sha256').update(client.host).digest('hex') !== pin)
    throw Error('Unexpected staging transport');
  const {rows:[permissions]} = await client.query(`SELECT
    NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)
    AND NOT EXISTS(SELECT FROM pg_auth_members WHERE member=r.oid)
    AND has_database_privilege(current_database(),'CREATE')
    AND has_schema_privilege('public','USAGE')
    AND NOT has_schema_privilege('public','CREATE')
    AND NOT has_database_privilege('cinedeal_app',current_database(),'CREATE')
    AND NOT has_schema_privilege('cinedeal_app','public','CREATE') AS ok
    FROM pg_roles r WHERE rolname=current_user`);
  if (!permissions?.ok) throw Error('Unexpected staging privileges');
  await client.query("SET LOCAL TIME ZONE 'Asia/Taipei'");
}
module.exports = {config,command,checkTarget};
