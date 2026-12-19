const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const request = require('supertest');
const { requestLogger, safeErrorMetadata, classifyDatabaseError } = require('../middleware/logger');
const errorHandler = require('../middleware/errorHandler');

test('request logs omit query secrets and reject unsafe or oversized request IDs', () => {
  const output = [];
  const originalLog = console.log;
  console.log = value => output.push(value);
  try {
    const response = new EventEmitter();
    response.setHeader = () => {};
    requestLogger({
      headers: { 'x-request-id': `attacker\n${'x'.repeat(100)}` },
      originalUrl: '/reset-password?token=private-reset-token',
      url: '/reset-password?token=private-reset-token',
      method: 'POST',
      route: { path: '/reset-password' },
      userId: 17,
    }, response, () => {});
    response.emit('finish');
  } finally {
    console.log = originalLog;
  }
  assert.equal(output.length, 1);
  assert.doesNotMatch(output[0], /private-reset-token|attacker/);
  const record = JSON.parse(output[0]);
  assert.equal(record.route, '/reset-password');
  assert.match(record.request_id, /^req_[a-f0-9]{8}$/);
});

test('Express access logs use route templates instead of concrete path or query values', async () => {
  const output = [];
  const originalLog = console.log;
  console.log = value => output.push(value);
  try {
    const app = express();
    app.use(requestLogger);
    app.get('/password-reset/:token', (req, res) => res.sendStatus(204));
    const response = await request(app).get('/password-reset/path-secret?email=private@example.test');
    assert.equal(response.status, 204);
  } finally {
    console.log = originalLog;
  }
  assert.equal(output.length, 1);
  assert.doesNotMatch(output[0], /path-secret|private@example\.test/);
  assert.equal(JSON.parse(output[0]).route, '/password-reset/:token');
});

test('server error logs retain safe codes but omit raw SQL, connection strings, and stacks', async () => {
  const output = [];
  const originalLog = console.log;
  console.log = value => output.push(value);
  try {
    const app = express();
    app.use(requestLogger);
    app.get('/database-failure', (req, res, next) => next(Object.assign(
      new Error('postgres://user:private-secret@db.test; SELECT customer_password FROM users'),
      { code: '08006', severity: 'FATAL' },
    )));
    app.use(errorHandler);
    const response = await request(app).get('/database-failure');
    assert.equal(response.status, 500);
    assert.equal(response.body.code, 'INTERNAL_SERVER_ERROR');
  } finally {
    console.log = originalLog;
  }
  const joined = output.join('\n');
  assert.doesNotMatch(joined, /private-secret|customer_password|postgres:\/\//);
  const errorRecord = output.map(line => JSON.parse(line)).find(line => line.type === 'UNHANDLED_EXCEPTION');
  assert.equal(errorRecord.error_code, '08006');
  assert.equal(errorRecord.error_severity, 'FATAL');
  assert.equal('stack' in errorRecord, false);
  assert.deepEqual(safeErrorMetadata({ name: 'DatabaseError', code: 'bad code', severity: 'fatal' }), {
    error_name: 'DatabaseError', error_code: 'UNKNOWN', error_severity: 'UNKNOWN',
  });
});

test('database failure categories are useful without exposing exception messages or connection details', () => {
  const cases = [
    [{ code: '28P01', message: 'password authentication failed for postgres://user:secret@host' }, 'DATABASE_AUTHENTICATION'],
    [{ code: 'ENOTFOUND', message: 'getaddrinfo ENOTFOUND db.private.example' }, 'DATABASE_NETWORK'],
    [{ code: 'ERR_TLS_CERT_ALTNAME_INVALID', message: 'certificate host mismatch' }, 'DATABASE_TLS'],
    [{ code: '57014', message: 'canceling statement due to statement timeout' }, 'DATABASE_TIMEOUT'],
    [{ code: 'DATABASE_SCHEMA_MISSING_TABLES', message: 'Required database tables are missing: users.' }, 'DATABASE_SCHEMA_MISMATCH'],
    [{ message: 'Query failed', cause: { code: 'ECONNREFUSED', message: 'connection refused at postgres://user:secret@host' } }, 'DATABASE_NETWORK'],
  ];
  for (const [error, expectedCategory] of cases) {
    const output = JSON.stringify({ database_error_category: classifyDatabaseError(error) });
    assert.equal(classifyDatabaseError(error), expectedCategory);
    assert.doesNotMatch(output, /secret|private\.example|users/);
  }
});

test('backend controller and service error logs do not pass raw exception messages', () => {
  for (const directory of ['controllers', 'services']) {
    for (const name of fs.readdirSync(path.join(__dirname, '..', directory))) {
      if (!name.endsWith('.js')) continue;
      const source = fs.readFileSync(path.join(__dirname, '..', directory, name), 'utf8');
      assert.doesNotMatch(source, /console\.error\([^;\r\n]*,\s*(?:err|error|facetErr|trendErr|emailErr)(?:\.message)?\s*\)/, `${directory}/${name} must sanitize raw exception logs`);
      assert.doesNotMatch(source, /logger\.error\([^;\r\n]*\berror:\s*err\.message/, `${directory}/${name} must sanitize logger error fields`);
    }
  }
});
