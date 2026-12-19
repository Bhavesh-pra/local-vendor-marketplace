const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Pool } = require('pg');
const { createPgAdapter } = require('../pgAdapter');
const { testConnection } = require('./testConnection');
const { createAnalyticsController } = require('../controllers/analyticsController');

const connectionString = process.env.PG_TEST_DATABASE_URL;
const projectRef = process.env.PG_TEST_PROJECT_REF;
const enabled = process.env.RUN_POSTGRES_INTEGRATION === 'true' && Boolean(
  connectionString && projectRef && process.env.PG_TEST_DATABASE_APPROVED === 'dedicated-non-production'
);

const responseRecorder = () => {
  const response = {};
  response.status = code => { response.statusCode = code; return response; };
  response.json = body => { response.body = body; return response; };
  return response;
};

test('telemetry rejects missing sessions and ignores unknown events without database writes', async () => {
  const database = {
    get: async () => { throw new Error('unexpected read'); },
    run: async () => { throw new Error('unexpected write'); },
  };
  const controller = createAnalyticsController(database);

  const missingSession = responseRecorder();
  await controller.logEvent({ body: { event_name: 'product_view' } }, missingSession);
  assert.equal(missingSession.statusCode, 400);
  assert.deepEqual(missingSession.body, { message: 'Missing session_id' });

  const unknownEvent = responseRecorder();
  await controller.logEvent({ body: { event_name: 'unknown_event_type', session_id: 'ignored-session' } }, unknownEvent);
  assert.equal(unknownEvent.statusCode, 200);
  assert.deepEqual(unknownEvent.body, { message: 'Event ignored' });
});

test('PostgreSQL telemetry accepts events, deduplicates product views, and ignores unknown names', { skip: !enabled }, async t => {
  const target = testConnection({
    url: connectionString,
    projectRef,
    approved: process.env.PG_TEST_DATABASE_APPROVED,
  });
  const pool = new Pool({
    ...target,
    max: 1,
    connectionTimeoutMillis: 3000,
    statement_timeout: 5000,
    query_timeout: 6000,
  });
  t.after(() => pool.end());

  const database = createPgAdapter(pool);
  await database.exec(`
    CREATE TEMP TABLE analytics_events (
      id BIGSERIAL PRIMARY KEY,
      event_name TEXT NOT NULL,
      user_id INTEGER,
      session_id TEXT NOT NULL,
      product_id INTEGER,
      category_id INTEGER,
      metadata TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
  const controller = createAnalyticsController(database);

  const accepted = responseRecorder();
  await controller.logEvent({
    userId: 42,
    body: {
      event_name: 'product_view',
      session_id: 'telemetry-integration-session',
      product_id: 10,
      category_id: 2,
      metadata: { referrer: 'integration-test' },
    },
  }, accepted);
  assert.equal(accepted.statusCode, 202);
  assert.deepEqual(accepted.body, { message: 'Event accepted' });

  let storedEvent;
  for (let attempt = 0; attempt < 30 && !storedEvent; attempt++) {
    storedEvent = await database.get(
      'SELECT event_name, user_id, session_id, product_id, category_id, metadata FROM analytics_events WHERE session_id = ?',
      ['telemetry-integration-session'],
    );
    if (!storedEvent) await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.ok(storedEvent, 'accepted event is written asynchronously');
  assert.equal(storedEvent.event_name, 'product_view');
  assert.equal(storedEvent.user_id, 42);
  assert.equal(storedEvent.product_id, 10);
  assert.equal(storedEvent.category_id, 2);
  assert.deepEqual(JSON.parse(storedEvent.metadata), { referrer: 'integration-test' });

  const duplicate = responseRecorder();
  await controller.logEvent({
    body: { event_name: 'product_view', session_id: 'telemetry-integration-session', product_id: 10 },
  }, duplicate);
  assert.equal(duplicate.statusCode, 202);
  assert.deepEqual(duplicate.body, { message: 'Event ignored (deduplicated)' });

  const ignored = responseRecorder();
  await controller.logEvent({
    body: { event_name: 'unknown_event_type', session_id: 'unknown-telemetry-session' },
  }, ignored);
  assert.equal(ignored.statusCode, 200);
  assert.deepEqual(ignored.body, { message: 'Event ignored' });
  assert.equal(await database.get('SELECT id FROM analytics_events WHERE session_id = ?', ['unknown-telemetry-session']), undefined);
});
