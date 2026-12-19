async function applySecurityMigration() {
  throw new Error('Direct Supabase security DDL is disabled. The lockdown is migration 006_public_schema_lockdown; apply it only through the reviewed versioned migration runner.');
}

if (require.main === module) {
  applySecurityMigration().catch(error => {
    console.error(`Supabase security migration refused: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { applySecurityMigration };
