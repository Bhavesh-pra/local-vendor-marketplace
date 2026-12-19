const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { createApiMetricsMiddleware } = require('../apiMetrics');

test('health probes do not write metrics and ordinary requests write once', async () => {
  const writes = [];
  const db = { isPostgres: true, run: async (...args) => writes.push(args) };
  const app = express();
  app.use(createApiMetricsMiddleware(db));
  app.get('/api/ready', (req, res) => res.sendStatus(200));
  app.get('/api/products', (req, res) => res.sendStatus(200));
  await request(app).get('/api/ready');
  await request(app).get('/api/products');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(writes.length, 1);
});

test('metric write failures are contained and logged without leaking error text', async () => {
  const events = [];
  const app = express();
  app.use(createApiMetricsMiddleware({ isPostgres: true, run: async () => { throw new Error('secret connection string'); } }, {
    logError: (...args) => events.push(args),
  }));
  app.get('/api/products', (req, res) => res.sendStatus(200));
  assert.equal((await request(app).get('/api/products')).status, 200);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(events[0][0], 'API_METRIC_WRITE_FAILED');
  assert.doesNotMatch(JSON.stringify(events), /secret connection string/);
});
