# M2-08 Neon staging

Run manually from server with Node 26. Never set migration credentials in Render,
Git, command arguments or the API environment. Use a fresh PowerShell session.
The host is the direct (non-pooler) endpoint shown in the Neon Connect dialog
for cinedeal-staging / production / cinedeal_staging. Use the dedicated
cinedeal_migrator password. Verify the snapshot before writes.

~~~powershell
$env:APP_ENV = 'staging'
$env:CINEDEAL_STAGING_HOST = Read-Host 'Direct Neon hostname only'
try {
    $cred = Get-Credential -UserName cinedeal_migrator -Message 'Neon staging'
    if (!$cred) { throw 'Cancelled' }
    $env:CINEDEAL_STAGING_MIGRATION_PASSWORD = $cred.GetNetworkCredential().Password
    npm.cmd run staging:status
} finally {
    Remove-Item Env:CINEDEAL_STAGING_MIGRATION_PASSWORD,Env:CINEDEAL_STAGING_HOST,Env:APP_ENV -ErrorAction SilentlyContinue
    Remove-Variable cred -ErrorAction SilentlyContinue
}
~~~

For each approved operation repeat the block with the status command replaced:
- STEP 05 only: npm.cmd run staging:up -- cinedeal_staging
- STEP 06 only: npm.cmd run staging:seed -- cinedeal_staging

Before up, have the database owner install btree_gist in public. Check status after up.
If disconnected, inspect status before retrying. No staging down command.
The API and local CLI remain independent. No automatic migrations on deployment.
Run npm.cmd run test:staging for offline guard tests. Review the host fingerprint
and fixture together if the Neon endpoint changes.

## M3 deployment readiness

For M3-08, apply 003 before deploying the API. Use GET /api/v1/ready as
the Render readiness check. It checks the application role and the required
columns on all three views, including when the catalogue is empty. Expect
200 with status ready, or 503 with status unavailable. /api/v1/health/db
only verifies database identity. Run npm run test:api:local against the
seeded local database to exercise the visibility rules with read-only CTEs.

## STEP 07 - read-only verification
Use the same PowerShell block above, replacing the status line with
~~~powershell
npm.cmd run staging:verify
if ($LASTEXITCODE -ne 0) { throw 'Staging verification failed' }
~~~
Expect PASS STEP 07 only after rollback. This compares the exact initial seed
baseline, migration hashes, audit coverage, validated FK count, and each visible
price and saving on the seed date and today in Taipei in one read-only snapshot.
Later legitimate edits can cause a mismatch. Inspect differences before acting.
Do not reseed to fix a failed check.

From server, npm test includes health, migration, staging, verification and
frontend logic tests without a live database. npm run test:migrations and
npm run test:staging remain available separately.
