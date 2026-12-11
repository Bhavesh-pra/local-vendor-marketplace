require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const { postgresTlsOptions } = require('../securityConfig');

async function applySecurityMigration() {
  if (process.env.USE_POSTGRES !== 'true') {
    throw new Error('Set USE_POSTGRES=true before applying the Supabase security migration.');
  }
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');

  const databaseUrl = new URL(process.env.DATABASE_URL);
  if (!databaseUrl.hostname.endsWith('.pooler.supabase.com') || databaseUrl.port !== '5432') {
    throw new Error('Use the Supabase Session Pooler endpoint on port 5432.');
  }

  const migrationPath = path.resolve(__dirname, '../migrations/supabase/03_lock_down_public_api.sql');
  const migrationSql = fs.readFileSync(migrationPath, 'utf8');
  const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: postgresTlsOptions() });

  try {
    await client.connect();
    await client.query(migrationSql);

    const result = await client.query(`
      SELECT
        count(*) FILTER (WHERE c.relkind IN ('r', 'p')) AS public_tables,
        count(*) FILTER (WHERE c.relkind IN ('r', 'p') AND c.relrowsecurity) AS rls_enabled_tables,
        has_schema_privilege('anon', 'public', 'USAGE') AS anon_schema_access,
        has_schema_privilege('authenticated', 'public', 'USAGE') AS authenticated_schema_access
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
    `);
    const status = result.rows[0];
    if (Number(status.public_tables) !== Number(status.rls_enabled_tables) ||
        status.anon_schema_access || status.authenticated_schema_access) {
      throw new Error('Post-migration privilege verification failed.');
    }

    console.log(JSON.stringify({
      status: 'applied and verified',
      publicTables: Number(status.public_tables),
      rlsEnabledTables: Number(status.rls_enabled_tables),
      anonSchemaAccess: status.anon_schema_access,
      authenticatedSchemaAccess: status.authenticated_schema_access
    }));
  } finally {
    await client.end();
  }
}

if (require.main === module) {
  applySecurityMigration().catch(error => {
    console.error(`Supabase security migration failed: ${error.message}`);
    process.exit(1);
  });
}

module.exports = { applySecurityMigration };
