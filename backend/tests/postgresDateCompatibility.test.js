const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createAnalyticsController } = require('../controllers/analyticsController');
const { createPaymentController } = require('../controllers/paymentController');

const mockResponse = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

test('PostgreSQL telemetry and payment retry queries avoid SQLite-only date functions', async (t) => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousSimulator = process.env.ENABLE_PAYMENT_SIMULATOR;
  process.env.NODE_ENV = 'test';
  process.env.ENABLE_PAYMENT_SIMULATOR = 'true';
  t.after(() => {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousSimulator === undefined) delete process.env.ENABLE_PAYMENT_SIMULATOR;
    else process.env.ENABLE_PAYMENT_SIMULATOR = previousSimulator;
  });

  const analyticsQueries = [];
  const analyticsDb = {
    isPostgres: true,
    async get(sql) { analyticsQueries.push(sql); return null; },
    async run(sql) { analyticsQueries.push(sql); return { changes: 1 }; },
  };
  const analytics = createAnalyticsController(analyticsDb);
  const telemetryResponse = mockResponse();
  await analytics.logEvent({
    body: { event_name: 'product_view', session_id: 'postgres-test-session', product_id: 1 },
    userId: null,
  }, telemetryResponse);
  assert.equal(telemetryResponse.statusCode, 202);
  assert.match(analyticsQueries[0], /CURRENT_TIMESTAMP - INTERVAL '30 minutes'/);
  assert.doesNotMatch(analyticsQueries[0], /datetime\s*\(/i);

  const paymentQueries = [];
  const paymentDb = {
    isPostgres: true,
    async get(sql) {
      paymentQueries.push(sql);
      if (sql.includes('FROM orders')) {
        return { order_id: 20, user_id: 7, total_amount: 125, status: 'pending', payment_status: 'pending' };
      }
      if (sql.includes('COUNT(*) AS count FROM payments')) return { count: 0 };
      if (sql.includes('FROM payments WHERE payment_id')) return { payment_id: 60, status: 'created' };
      return null;
    },
    async run(sql) {
      paymentQueries.push(sql);
      return { lastID: 60, changes: 1 };
    },
  };
  const payment = createPaymentController(paymentDb);
  const paymentResponse = mockResponse();
  await payment.retryPayment({
    body: { order_id: 20, payment_method: 'COD' },
    headers: {},
    userId: 7,
    role: 'admin',
  }, paymentResponse);
  assert.equal(paymentResponse.statusCode, 201);
  const failureQuery = paymentQueries.find((sql) => sql.includes('COUNT(*) AS count FROM payments'));
  assert.ok(failureQuery, 'payment retry should check recent failed attempts');
  assert.match(failureQuery, /CURRENT_TIMESTAMP - INTERVAL '5 minutes'/);
  assert.doesNotMatch(failureQuery, /datetime\s*\(/i);
});
