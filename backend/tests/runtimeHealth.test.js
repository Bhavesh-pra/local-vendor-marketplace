const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { registerHealthRoutes } = require('../health');
const { REQUIRED_RUNTIME_TABLES, REQUIRED_POSTGRES_COLUMNS } = require('../requiredSchema');

const readyDb = {
  isPostgres: true,
  get: async sql => sql.includes('SELECT 1') ? { ok: 1 } : { id: '012_pickup_schedule' },
  all: async sql => sql.includes('information_schema.tables')
    ? REQUIRED_RUNTIME_TABLES.map(name => ({ name }))
    : Object.entries(REQUIRED_POSTGRES_COLUMNS).flatMap(([table_name, columns]) => columns.map(column_name => ({ table_name, column_name }))),
};

const appFor = (database, options = {}) => {
  const app = express();
  app.use((req, res, next) => { req.requestId = 'test-request'; next(); });
  registerHealthRoutes(app, { getDatabase: () => database, ...options });
  return app;
};

test('health endpoints distinguish liveness from readiness and expose no internals', async () => {
  const app = appFor(readyDb);
  assert.equal((await request(app).get('/api/health')).status, 200);
  assert.equal((await request(app).get('/api/live')).status, 200);
  const ready = await request(app).get('/api/ready');
  assert.equal(ready.status, 200);
  assert.equal(ready.body.status, 'ready');
  const unavailable = await request(appFor(null)).get('/api/ready');
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.body.code, 'DATABASE_UNAVAILABLE');
});

test('readiness timeout is bounded and database details are logged but hidden', async () => {
  const events = [];
  const app = appFor({ get: () => new Promise(() => {}), all: async () => [] }, {
    timeoutMs: 15,
    logError: (...args) => events.push(args),
  });
  const response = await request(app).get('/api/ready');
  assert.equal(response.status, 503);
  assert.equal(response.body.code, 'READINESS_TIMEOUT');
  assert.doesNotMatch(JSON.stringify(response.body), /password|postgres|SELECT/i);
  assert.equal(events[0][0], 'READINESS_CHECK_FAILED');
});

test('readiness rejects a PostgreSQL schema with a required column missing', async () => {
  const partialDb = {
    ...readyDb,
    all: async sql => sql.includes('information_schema.tables')
      ? REQUIRED_RUNTIME_TABLES.map(name => ({ name }))
      : Object.entries(REQUIRED_POSTGRES_COLUMNS).flatMap(([table_name, columns]) =>
        columns.filter(column_name => !(table_name === 'orders' && column_name === 'total_amount'))
          .map(column_name => ({ table_name, column_name }))),
  };
  const response = await request(appFor(partialDb)).get('/api/ready');
  assert.equal(response.status, 503);
  assert.equal(response.body.code, 'SCHEMA_NOT_READY');
});

test('readiness reports Storage unavailability without exposing provider details', async () => {
  const response = await request(appFor(readyDb, { checkStorage: async () => { throw Object.assign(new Error('private provider details'), { code: 'STORAGE_UNAVAILABLE' }); } })).get('/api/ready');
  assert.equal(response.status, 503);
  assert.equal(response.body.code, 'STORAGE_UNAVAILABLE');
  assert.doesNotMatch(JSON.stringify(response.body), /private provider details|secret|key/i);
});

