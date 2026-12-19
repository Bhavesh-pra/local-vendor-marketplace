const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const { createPgAdapter } = require('../pgAdapter');
const { isSupabasePostgresUrl, getPostgresTimeoutSettings } = require('../config');
const { postgresTlsOptions } = require('../securityConfig');
const { requireNonProductionPostgresTarget } = require('./nonProductionTarget');

const MIGRATIONS_DIR = path.join(__dirname, '../migrations/runtime');
const TRACKING_TABLE = 'app_schema_migrations';
const readMigrations = () => {
  const migrations = fs.readdirSync(MIGRATIONS_DIR).filter(name => /^\d{3}_[a-z0-9_]+\.js$/.test(name)).sort().map(file => {
  const migration = require(path.join(MIGRATIONS_DIR, file));
  if (migration.id !== file.replace(/\.js$/, '') || typeof migration.up !== 'function') throw new Error(`Invalid migration module: ${file}`);
  const checksumInput = [fs.readFileSync(path.join(MIGRATIONS_DIR, file)), ...(migration.checksumFiles || []).map(relative => fs.readFileSync(path.resolve(MIGRATIONS_DIR, relative)))];
  return { ...migration, file, checksum: crypto.createHash('sha256').update(Buffer.concat(checksumInput.flatMap((content, index) => [Buffer.from(`\n--source-${index}--\n`), content]))).digest('hex') };
  });
  if (new Set(migrations.map(migration => migration.id)).size !== migrations.length) throw new Error('Duplicate migration ID found.');
  return migrations;
};

async function runMigrations(database, migrations = readMigrations()) {
  const newlyApplied = [];
  await database.withContext(async () => {
    await database.run('BEGIN');
    await database.get('SELECT pg_advisory_xact_lock(1414745677, 0)');
    await database.exec(`CREATE TABLE IF NOT EXISTS ${TRACKING_TABLE} (
      id TEXT PRIMARY KEY,
      checksum TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`);
    const applied = await database.all(`SELECT id, checksum FROM ${TRACKING_TABLE} ORDER BY id`);
    const appliedById = new Map(applied.map(row => [row.id, row.checksum]));
    const knownIds = new Set(migrations.map(migration => migration.id));
    for (const row of applied) {
      if (!knownIds.has(row.id)) throw new Error(`Database contains unknown migration ${row.id}; restore the matching migration file before continuing.`);
    }
    for (const migration of migrations) {
      const priorChecksum = appliedById.get(migration.id);
      if (priorChecksum) {
        if (priorChecksum !== migration.checksum) throw new Error(`Applied migration ${migration.id} has changed; create a new migration instead.`);
        continue;
      }
      await migration.up(database);
      await database.run(`INSERT INTO ${TRACKING_TABLE} (id, checksum) VALUES (?, ?)`, [migration.id, migration.checksum]);
      appliedById.set(migration.id, migration.checksum);
      newlyApplied.push(migration.id);
    }
    await database.run('COMMIT');
  });
  for (const id of newlyApplied) console.info(`Applied migration ${id}`);
  return migrations.map(({ id }) => id);
}

async function main() {
  const connectionString = requireNonProductionPostgresTarget({
    url: process.env.PG_MIGRATION_DATABASE_URL,
    projectRef: process.env.PG_MIGRATION_PROJECT_REF,
    approved: process.env.PG_MIGRATION_APPROVED,
  });
  if (!isSupabasePostgresUrl(connectionString)) throw new Error('A valid Supabase PostgreSQL URL is required for the isolated migration target.');
  const pool = new Pool({ connectionString, ssl: postgresTlsOptions(), ...getPostgresTimeoutSettings() });
  const database = createPgAdapter(pool);
  try { await runMigrations(database); }
  finally { await database.close(); }
}

if (require.main === module) main().catch(error => { console.error(`Migration failed: ${error.message}`); process.exitCode = 1; });
module.exports = { readMigrations, runMigrations, main };
