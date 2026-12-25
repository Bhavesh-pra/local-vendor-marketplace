const test = require('node:test');
const assert = require('node:assert/strict');
const { readMigrations, runMigrations } = require('../scripts/migrate');
const baselineMigration = require('../migrations/runtime/000_supabase_baseline');
const lockdownMigration = require('../migrations/runtime/006_public_schema_lockdown');

function createMigrationDb() {
  const records = new Map();
  const calls = [];
  const database = {
    withContext: async callback => {
      try { return await callback(); }
      catch (error) { calls.push('ROLLBACK'); throw error; }
    },
    run: async (sql, params = []) => {
      calls.push(sql);
      if (/INSERT INTO app_schema_migrations/i.test(sql)) records.set(params[0], params[1]);
      return { changes: 1 };
    },
    exec: async sql => { calls.push(sql); },
    get: async sql => { calls.push(sql); return null; },
    all: async sql => {
      calls.push(sql);
      if (/SELECT id, checksum FROM app_schema_migrations/i.test(sql)) return [...records].map(([id, checksum]) => ({ id, checksum }));
      return [];
    },
  };
  return { database, records, calls };
}

test('runtime migrations are ordered and tracked by immutable checksums', async () => {
  const migrations = readMigrations();
  assert.deepEqual(migrations.map(migration => migration.id), [
    '000_supabase_baseline', '001_runtime_core', '002_delivery', '003_udhari', '004_order_compatibility', '005_customer_payment_support', '006_public_schema_lockdown', '007_order_notes', '008_supplier_payout_reference', '009_verified_customer_phone', '010_phone_challenges', '011_order_item_snapshot', '012_pickup_schedule', '013_google_login', '014_google_linking',
  ]);
  const { database, records, calls } = createMigrationDb();
  await runMigrations(database);
  assert.ok(calls.includes('ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS notes TEXT'));
  assert.equal(records.size, migrations.length);
  assert.ok(calls.some(sql => /pg_advisory_xact_lock/.test(sql)));
  const firstRunCount = calls.length;
  await runMigrations(database);
  assert.equal(calls.length, firstRunCount + 5); // begin, lock, table check, read tracking, commit
});

test('applied migration checksum drift is rejected', async () => {
  const { database, records } = createMigrationDb();
  records.set('001_runtime_core', 'wrong-checksum');
  await assert.rejects(runMigrations(database), /has changed/);
});

test('failed migration aborts the transaction without recording or committing it', async () => {
  const { database, records, calls } = createMigrationDb();
  const migration = { id: '001_test_failure', checksum: 'test-checksum', up: async () => { throw new Error('controlled migration failure'); } };
  await assert.rejects(runMigrations(database, [migration]), /controlled migration failure/);
  assert.equal(records.size, 0);
  assert.ok(calls.includes('ROLLBACK'));
  assert.ok(!calls.some(sql => sql === 'COMMIT'));
  assert.ok(!calls.some(sql => /INSERT INTO app_schema_migrations/i.test(sql)));
});

test('fresh baseline runs only for an empty core schema and refuses partial initialization', async () => {
  let executedSql;
  const freshDb = {
    all: async () => [],
    exec: async sql => { executedSql = sql; },
  };
  await baselineMigration.up(freshDb);
  assert.match(executedSql, /CREATE TABLE IF NOT EXISTS users/i);
  assert.match(executedSql, /CREATE TABLE IF NOT EXISTS orders/i);

  let partialSchemaChanged = false;
  await assert.rejects(baselineMigration.up({
    all: async () => [{ table_name: 'users' }],
    exec: async () => { partialSchemaChanged = true; },
  }), /partially initialized database/);
  assert.equal(partialSchemaChanged, false);

  let existingSchemaChanged = false;
  await baselineMigration.up({
    all: async () => ['users', 'products', 'orders'].map(table_name => ({ table_name })),
    exec: async () => { existingSchemaChanged = true; },
  });
  assert.equal(existingSchemaChanged, false);
});

test('public-schema lockdown SQL is nested in the migration transaction', async () => {
  let executedSql;
  await lockdownMigration.up({ exec: async sql => { executedSql = sql; } });
  assert.doesNotMatch(executedSql, /^\s*BEGIN;\s*$/im);
  assert.doesNotMatch(executedSql, /^\s*COMMIT;\s*$/im);
  assert.match(executedSql, /ENABLE ROW LEVEL SECURITY/i);
});
