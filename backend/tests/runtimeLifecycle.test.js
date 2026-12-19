const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createGracefulShutdown, getStartupFailureEvent } = require('../lifecycle');

test('startup failure events distinguish schema and connection failures', () => {
  assert.equal(getStartupFailureEvent('required_schema_validation'), 'DATABASE_SCHEMA_VALIDATION_FAILED');
  assert.equal(getStartupFailureEvent('telemetry_scheduler_initialization'), 'DATABASE_STARTUP_INITIALIZATION_FAILED');
  assert.equal(getStartupFailureEvent('database_connection'), 'DB_CONNECTION_ERROR');
});

test('shutdown waits for startup, closes HTTP then database, and runs once', async () => {
  const events = [];
  let releaseStartup;
  const startup = new Promise(resolve => { releaseStartup = resolve; });
  const server = { listening: true, close: callback => { events.push('http'); callback(); } };
  const shutdown = createGracefulShutdown({
    getServer: () => server,
    waitForStartup: () => startup,
    closeDatabase: async () => events.push('database'),
    logger: { info: event => events.push(event), warn() {}, error() {} },
    exit: code => events.push(`exit:${code}`), timeoutMs: 500,
  });
  const first = shutdown('SIGTERM');
  assert.equal(shutdown('SIGINT'), first);
  releaseStartup();
  assert.equal(await first, 0);
  assert.deepEqual(events.filter(item => ['http', 'database'].includes(item)), ['http', 'database']);
  assert.equal(events.at(-1), 'exit:0');
});

test('shutdown closes database even if startup never produced a server', async () => {
  const events = [];
  const shutdown = createGracefulShutdown({
    getServer: () => undefined,
    closeDatabase: async () => events.push('database'),
    logger: { info() {}, warn() {}, error() {} },
    exit: code => events.push(code), timeoutMs: 500,
  });
  assert.equal(await shutdown('SIGTERM'), 0);
  assert.deepEqual(events, ['database', 0]);
});

test('shutdown still closes the database when startup rejects', async () => {
  const events = [];
  const shutdown = createGracefulShutdown({
    getServer: () => undefined,
    waitForStartup: async () => { throw new Error('startup failed'); },
    closeDatabase: async () => events.push('database'),
    logger: { info() {}, warn() {}, error: event => events.push(event) },
    exit: code => events.push(code), timeoutMs: 500,
  });
  assert.equal(await shutdown('UNHANDLED_REJECTION'), 1);
  assert.deepEqual(events, ['database', 'SHUTDOWN_ERROR', 1]);
});

test('fatal unhandled errors clean up resources and exit unsuccessfully', async () => {
  const events = [];
  const shutdown = createGracefulShutdown({
    getServer: () => undefined,
    closeDatabase: async () => events.push('database'),
    logger: { info() {}, warn() {}, error() {} },
    exit: code => events.push(code), timeoutMs: 500,
  });
  assert.equal(await shutdown('UNHANDLED_REJECTION'), 1);
  assert.deepEqual(events, ['database', 1]);
});

test('server startup errors clean up and exit unsuccessfully', async () => {
  const events = [];
  const shutdown = createGracefulShutdown({
    getServer: () => undefined,
    closeDatabase: async () => events.push('database'),
    logger: { info() {}, warn() {}, error() {} },
    exit: code => events.push(code), timeoutMs: 500,
  });
  assert.equal(await shutdown('SERVER_ERROR'), 1);
  assert.deepEqual(events, ['database', 1]);
});

test('shutdown still closes the database after an HTTP close error', async () => {
  const events = [];
  const shutdown = createGracefulShutdown({
    getServer: () => ({ listening: true, close: callback => callback(new Error('close failed')) }),
    closeDatabase: async () => events.push('database'),
    logger: { info() {}, warn() {}, error() {} },
    exit: code => events.push(code), timeoutMs: 500,
  });
  assert.equal(await shutdown('SIGTERM'), 1);
  assert.deepEqual(events, ['database', 1]);
});
