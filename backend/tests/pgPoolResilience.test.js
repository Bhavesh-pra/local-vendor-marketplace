const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { Pool } = require('pg');
const { createPgAdapter } = require('../pgAdapter');
const { attachPostgresPoolErrorHandler } = require('../db');
const { scopeController } = require('../services/controllerScope');
const { getPostgresTimeoutSettings } = require('../config');

const makeClient = (query, releaseCalls = []) => ({
  query,
  release: (destroy = false) => releaseCalls.push(destroy),
});

test('idle pool errors are logged without credentials and leave recovery to the pool', () => {
  const pool = new EventEmitter();
  Object.assign(pool, { totalCount: 4, idleCount: 2, waitingCount: 1 });
  const logs = [];
  attachPostgresPoolErrorHandler(pool, (...entry) => logs.push(entry));

  pool.emit('error', Object.assign(
    new Error('postgresql://user:secret@db.example.test/marketplace'),
    { code: 'ECONNRESET', severity: 'FATAL' },
  ), { processID: 42 });

  assert.equal(logs.length, 1);
  assert.equal(logs[0][0], 'PG_POOL_IDLE_CLIENT_ERROR');
  assert.deepEqual(logs[0][1].pool, { total_count: 4, idle_count: 2, waiting_count: 1 });
  assert.equal(logs[0][1].client_process_id, 42);
  assert.match(logs[0][1].recovery_policy, /never replayed/);
  assert.doesNotMatch(JSON.stringify(logs), /secret|postgresql:\/\//);
});

test('pool connection acquisition timeouts become controlled database timeout errors', async () => {
  const pool = {
    connect: async () => { throw new Error('timeout exceeded when trying to connect'); },
  };
  const db = createPgAdapter(pool);

  await assert.rejects(db.get('SELECT 1'), error =>
    error.code === 'DATABASE_TIMEOUT' && error.status === 503,
  );
});

test('configured pool bounds queued acquisition and applies statement deadlines to transaction clients', async t => {
  const clients = [];
  class ControlledClient extends EventEmitter {
    constructor(config) {
      super();
      this.config = config;
      this.connected = false;
      clients.push(this);
    }

    connect(callback) {
      this.connected = true;
      callback(null);
    }

    isConnected() { return this.connected; }

    query() { return Promise.resolve({ rows: [], rowCount: 1 }); }

    end(callback) {
      this.connected = false;
      callback?.();
    }
  }

  const settings = getPostgresTimeoutSettings({
    PG_CONNECTION_TIMEOUT_MS: '1000',
    PG_STATEMENT_TIMEOUT_MS: '1000',
    PG_QUERY_TIMEOUT_MS: '2000',
  });
  const pool = new Pool({ ...settings, max: 1, Client: ControlledClient });
  const keepTestProcessAlive = setTimeout(() => {}, 2000);
  t.after(async () => {
    clearTimeout(keepTestProcessAlive);
    await pool.end();
  });

  const db = createPgAdapter(pool);
  await db.withContext(async () => {
    await db.run('BEGIN');
    await db.get('SELECT 1');
    await db.run('COMMIT');
  });
  assert.equal(pool.options.connectionTimeoutMillis, 1000);
  assert.equal(clients[0].config.statement_timeout, 1000);
  assert.equal(clients[0].config.query_timeout, 2000);

  const held = await pool.connect();
  await assert.rejects(pool.connect(), /timeout exceeded when trying to connect/);
  held.release();
});

test('client query timeout returns a controlled error and destroys the client', async () => {
  const releases = [];
  const client = makeClient(async () => { throw new Error('Query read timeout'); }, releases);
  const db = createPgAdapter({ connect: async () => client });

  await assert.rejects(db.get('SELECT pg_sleep(5)'), error =>
    error.code === 'DATABASE_TIMEOUT' && error.status === 503,
  );
  assert.deepEqual(releases, [true]);
});

test('per-query timeout overrides the pool default and destroys the timed-out client', async () => {
  const releases = [];
  let observedTimeout;
  const client = makeClient(async config => {
    observedTimeout = config.query_timeout;
    throw new Error('Query read timeout');
  }, releases);
  const db = createPgAdapter({ connect: async () => client });
  await assert.rejects(db.getWithTimeout('SELECT 1', [], 5000), error => error.code === 'DATABASE_TIMEOUT');
  assert.equal(observedTimeout, 5000);
  assert.deepEqual(releases, [true]);
});

test('BEGIN failure destroys and releases the acquired transaction client once', async () => {
  const calls = [];
  const releases = [];
  const client = makeClient(async sql => {
    calls.push(sql);
    throw new Error('begin failed');
  }, releases);
  const db = createPgAdapter({ connect: async () => client });

  await assert.rejects(db.withContext(() => db.run('BEGIN TRANSACTION')), /begin failed/);
  assert.deepEqual(calls, ['BEGIN ISOLATION LEVEL SERIALIZABLE']);
  assert.deepEqual(releases, [true]);
});

test('SQL failure rolls back before returning the client to the pool', async () => {
  const calls = [];
  const releases = [];
  const client = makeClient(async sql => {
    calls.push(sql);
    if (sql === 'SELECT broken_query') throw new Error('SQL execution failed');
    return { rows: [], rowCount: 0 };
  }, releases);
  const db = createPgAdapter({ connect: async () => client });

  await assert.rejects(db.withContext(async () => {
    await db.run('BEGIN');
    await db.get('SELECT broken_query');
  }), /SQL execution failed/);

  assert.deepEqual(calls, ['BEGIN ISOLATION LEVEL SERIALIZABLE', 'SELECT broken_query', 'ROLLBACK']);
  assert.deepEqual(releases, [false]);
});

test('COMMIT failure destroys and releases its client exactly once', async () => {
  const calls = [];
  const releases = [];
  const client = makeClient(async sql => {
    calls.push(sql);
    if (sql === 'COMMIT') throw new Error('commit failed');
    return { rows: [], rowCount: 0 };
  }, releases);
  const db = createPgAdapter({ connect: async () => client });

  await assert.rejects(db.withContext(async () => {
    await db.run('BEGIN');
    await db.run('COMMIT');
  }), /commit failed/);

  assert.deepEqual(calls, ['BEGIN ISOLATION LEVEL SERIALIZABLE', 'COMMIT']);
  assert.deepEqual(releases, [true]);
});

test('ROLLBACK failure during context cleanup destroys and releases the client once', async () => {
  const calls = [];
  const releases = [];
  const client = makeClient(async sql => {
    calls.push(sql);
    if (sql === 'ROLLBACK') throw new Error('rollback failed');
    return { rows: [], rowCount: 0 };
  }, releases);
  const db = createPgAdapter({ connect: async () => client });

  await assert.rejects(db.withContext(async () => {
    await db.run('BEGIN');
    throw new Error('operation failed');
  }), error => {
    assert.ok(error instanceof AggregateError);
    assert.match(error.errors[0].message, /operation failed/);
    assert.match(error.errors[1].message, /rollback failed/);
    return error.code === 'DATABASE_TRANSACTION_CLEANUP_FAILED';
  });

  assert.deepEqual(calls, ['BEGIN ISOLATION LEVEL SERIALIZABLE', 'ROLLBACK']);
  assert.deepEqual(releases, [true]);
});

test('concurrent scoped transactions stay isolated on separate clients', async () => {
  let nextId = 0;
  const calls = [];
  const pool = {
    connect: async () => {
      const id = ++nextId;
      return makeClient(async sql => {
        calls.push([id, sql]);
        await new Promise(resolve => setTimeout(resolve, 2));
        return { rows: [], rowCount: 1 };
      }, []);
    },
  };
  const db = createPgAdapter(pool);
  const controller = scopeController(database => ({
    run: async value => {
      await database.run('BEGIN');
      await database.get(`SELECT '${value}'`);
      await database.run('COMMIT');
    },
  }))(db);

  await Promise.all([controller.run('first'), controller.run('second')]);

  const clientIds = new Set(calls.map(([id]) => id));
  assert.equal(clientIds.size, 2);
  for (const id of clientIds) {
    const statements = calls.filter(([clientId]) => clientId === id).map(([, sql]) => sql);
    assert.equal(statements[0], 'BEGIN ISOLATION LEVEL SERIALIZABLE');
    assert.equal(statements.at(-1), 'COMMIT');
    assert.equal(statements.length, 3);
  }
});
