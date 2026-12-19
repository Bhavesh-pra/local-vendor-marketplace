async function applySchema() {
  throw new Error('Direct Supabase schema DDL is disabled. Use the reviewed versioned migration runner so schema changes are tracked and ordered.');
}

if (require.main === module) {
  applySchema().catch(error => {
    console.error(`Supabase schema migration refused: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { applySchema };
