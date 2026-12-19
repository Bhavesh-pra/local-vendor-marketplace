const fs = require('node:fs');
const path = require('node:path');

const CORE_TABLES = ['users', 'products', 'orders'];
const baselinePath = path.join(__dirname, '../supabase/01_init_supabase_schema.sql');

async function up(database) {
  const rows = await database.all(
    'SELECT table_name FROM information_schema.tables WHERE table_schema = ? AND table_name = ANY(?)',
    ['public', CORE_TABLES],
  );
  const existing = new Set(rows.map(row => row.table_name));

  if (existing.size === 0) {
    await database.exec(fs.readFileSync(baselinePath, 'utf8'));
    return;
  }

  const missing = CORE_TABLES.filter(table => !existing.has(table));
  if (missing.length) {
    throw new Error(`Refusing to bootstrap a partially initialized database; core tables missing: ${missing.join(', ')}.`);
  }
  // Existing Supabase databases retain their current data and schema. The
  // subsequent versioned upgrade migrations and final schema checks validate it.
}

module.exports = {
  id: '000_supabase_baseline',
  checksumFiles: ['../../migrations/supabase/01_init_supabase_schema.sql'],
  up,
};
