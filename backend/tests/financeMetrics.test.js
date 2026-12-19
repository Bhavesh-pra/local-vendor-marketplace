const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Pool } = require('pg');
const { createPgAdapter } = require('../pgAdapter');
const { testConnection } = require('./testConnection');
const { createPayoutController } = require('../controllers/payoutController');

const connectionString = process.env.PG_TEST_DATABASE_URL;
const projectRef = process.env.PG_TEST_PROJECT_REF;
const enabled = process.env.RUN_POSTGRES_INTEGRATION === 'true' && Boolean(connectionString && projectRef && process.env.PG_TEST_DATABASE_APPROVED === 'dedicated-non-production');

test('finance metrics aggregate PostgreSQL payment, refund, payout, and settings data', { skip: !enabled }, async () => {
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

  try {
    const db = createPgAdapter(pool);
    await db.exec(`
      CREATE TEMP TABLE payments (
        payment_id INTEGER PRIMARY KEY,
        order_id INTEGER NOT NULL,
        payment_method TEXT NOT NULL,
        status TEXT NOT NULL,
        amount NUMERIC NOT NULL,
        transaction_reference TEXT,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TEMP TABLE refunds (
        refund_id INTEGER PRIMARY KEY,
        payment_id INTEGER NOT NULL,
        status TEXT NOT NULL,
        amount NUMERIC NOT NULL,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TEMP TABLE orders (
        order_id INTEGER PRIMARY KEY,
        order_number TEXT NOT NULL,
        user_id INTEGER NOT NULL
      );
      CREATE TEMP TABLE users (user_id INTEGER PRIMARY KEY, username TEXT NOT NULL);
      CREATE TEMP TABLE suppliers (supplier_id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL);
      CREATE TEMP TABLE supplier_payouts (
        payout_id INTEGER PRIMARY KEY,
        supplier_id INTEGER NOT NULL,
        order_id INTEGER NOT NULL,
        commission_deducted NUMERIC NOT NULL DEFAULT 0,
        platform_fee_deducted NUMERIC NOT NULL DEFAULT 0,
        amount NUMERIC NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TEMP TABLE platform_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `);

    await db.run('INSERT INTO users (user_id, username) VALUES (?, ?)', [1, 'Customer']);
    await db.run('INSERT INTO users (user_id, username) VALUES (?, ?)', [2, 'Supplier']);
    await db.run('INSERT INTO suppliers (supplier_id, user_id) VALUES (?, ?)', [1, 2]);
    await db.run('INSERT INTO orders (order_id, order_number, user_id) VALUES (?, ?, ?)', [1, 'ORD-1', 1]);
    await db.run('INSERT INTO payments (payment_id, order_id, payment_method, status, amount, transaction_reference) VALUES (?, ?, ?, ?, ?, ?)', [1, 1, 'UPI', 'completed', 100, 'TX-1']);
    await db.run('INSERT INTO payments (payment_id, order_id, payment_method, status, amount, transaction_reference) VALUES (?, ?, ?, ?, ?, ?)', [2, 1, 'COD', 'failed', 50, 'TX-2']);
    await db.run('INSERT INTO payments (payment_id, order_id, payment_method, status, amount, transaction_reference) VALUES (?, ?, ?, ?, ?, ?)', [3, 1, 'CARD', 'processing', 25, 'TX-3']);
    await db.run('INSERT INTO refunds (refund_id, payment_id, status, amount, created_at) VALUES (?, ?, ?, ?, ?)', [1, 1, 'completed', 10, '2026-01-01']);
    await db.run('INSERT INTO supplier_payouts (payout_id, supplier_id, order_id, commission_deducted, platform_fee_deducted, amount, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [1, 1, 1, 5, 2, 93, '2026-01-01']);
    await db.run('INSERT INTO platform_settings (key, value) VALUES (?, ?)', ['commission_percentage', '5']);

    const controller = createPayoutController(db);
    const response = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
    };
    await controller.getFinanceMetrics({ role: 'admin' }, response);

    assert.equal(response.statusCode, 200);
    const { successRate, ...metrics } = response.body.metrics;
    assert.ok(Math.abs(successRate - 100 / 3) < 1e-10);
    assert.deepEqual(metrics, {
      tpv: 100,
      failedCount: 1,
      pendingCount: 1,
      refundsIssued: 10,
      refundRate: 10,
      platformCommissions: 7,
    });
    assert.deepEqual(response.body.distribution, [{ payment_method: 'UPI', count: '1', total: '100' }]);
    assert.equal(response.body.refundRequests.length, 1);
    assert.equal(response.body.payouts.length, 1);
    assert.deepEqual(response.body.settings, [{ key: 'commission_percentage', value: '5' }]);
  } finally {
    await pool.end();
  }
});
