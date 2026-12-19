const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { applySecurityMigration } = require('../scripts/apply_supabase_security');
const { applySchema } = require('../scripts/apply_supabase_schema');

const migration = fs.readFileSync(
  path.join(__dirname, '../migrations/supabase/03_lock_down_public_api.sql'),
  'utf8'
);

test('Supabase lockdown enables RLS and revokes Data API grants without changing business rows', () => {
  assert.match(migration, /ALTER TABLE public\.%I ENABLE ROW LEVEL SECURITY/i);
  assert.match(migration, /FROM PUBLIC, anon, authenticated/i);
  assert.match(migration, /REVOKE ALL PRIVILEGES ON SCHEMA public/i);
  assert.match(migration, /ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public/i);
  assert.match(migration, /BEGIN;[\s\S]*COMMIT;/i);
  assert.doesNotMatch(migration, /\b(DROP TABLE|TRUNCATE|DELETE\s+FROM|UPDATE\s+public\.)\b/i);
});

test('legacy direct DDL commands refuse to bypass the versioned migration runner', async () => {
  await assert.rejects(applySecurityMigration(), /disabled.*versioned migration runner/);
  const legacyCommand = fs.readFileSync(path.join(__dirname, '../scripts/apply_supabase_security.js'), 'utf8');
  assert.doesNotMatch(legacyCommand, /require\(['"]pg['"]\)|new Client|DATABASE_URL|client\.query/);
  await assert.rejects(applySchema(), /Direct Supabase schema DDL is disabled/);
  const schemaCommand = fs.readFileSync(path.join(__dirname, '../scripts/apply_supabase_schema.js'), 'utf8');
  assert.doesNotMatch(schemaCommand, /require\(['"]pg['"]\)|new Client|DATABASE_URL|client\.query/);
});
