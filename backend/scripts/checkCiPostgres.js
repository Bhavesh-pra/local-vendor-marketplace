const assert = require('node:assert/strict');
const { Pool } = require('pg');
const { createPgAdapter } = require('../pgAdapter');

// Only exercise the local disposable database, never the store's DATABASE_URL.
const db = createPgAdapter(new Pool({
  host: '127.0.0.1', database: 'hariom_ci', user: 'postgres',
  port: Number(process.env.PGPORT || 5432), connectionTimeoutMillis: 5000,
}));

async function check() {
  assert.ok(await db.get('SELECT version FROM schema_versions WHERE version = ?', ['v1.0.0']));
  const exposed = await db.all(`
    SELECT relname FROM pg_class
    WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p')
      AND (NOT relrowsecurity OR
        has_table_privilege('anon', oid, 'SELECT, INSERT, UPDATE, DELETE') OR
        has_table_privilege('authenticated', oid, 'SELECT, INSERT, UPDATE, DELETE'))`);
  assert.deepEqual(exposed, [], 'Public tables must enforce RLS and deny direct client access');
  await db.withContext(async () => {
    await db.exec('BEGIN');
    const { lastID } = await db.run(
      'INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)',
      ['CiCustomer', 'ci@example.test', 'fixture']);
    assert.ok(lastID);
    const user = await db.get('SELECT role, session_version FROM users WHERE user_id = ?', [lastID]);
    assert.deepEqual(user, { role: 'customer', session_version: 0 });
    await db.exec('ROLLBACK');
    assert.equal(await db.get('SELECT user_id FROM users WHERE user_id = ?', [lastID]), undefined);
  });
}

check().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => db.close());
