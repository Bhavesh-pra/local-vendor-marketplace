const fs = require('node:fs');
const path = require('node:path');

const securityMigrationPath = path.join(__dirname, '../supabase/03_lock_down_public_api.sql');

async function up(database) {
  const sql = fs.readFileSync(securityMigrationPath, 'utf8')
    .split(/\r?\n/)
    .filter(line => !['BEGIN;', 'COMMIT;'].includes(line.trim().toUpperCase()))
    .join('\n');
  await database.exec(sql);
}

module.exports = {
  id: '006_public_schema_lockdown',
  checksumFiles: ['../../migrations/supabase/03_lock_down_public_api.sql'],
  up,
};
