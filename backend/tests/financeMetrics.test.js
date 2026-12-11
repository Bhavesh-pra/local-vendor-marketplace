const assert = require('node:assert/strict');
const { open } = require('sqlite');
const sqlite3 = require('sqlite3');
const { createPayoutController } = require('../controllers/payoutController');

async function main() {
  const db = await open({ filename: ':memory:', driver: sqlite3.Database });
  try {
    await db.exec(`
      CREATE TABLE payments (
        payment_id INTEGER PRIMARY KEY,
        order_id INTEGER NOT NULL,
        payment_method TEXT NOT NULL,
        status TEXT NOT NULL,
        amount REAL NOT NULL,
        transaction_reference TEXT
      );
      CREATE TABLE refunds (
        refund_id INTEGER PRIMARY KEY,
        payment_id INTEGER NOT NULL,
        status TEXT NOT NULL,
        amount REAL NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE orders (
        order_id INTEGER PRIMARY KEY,
        order_number TEXT NOT NULL,
        user_id INTEGER NOT NULL
      );
      CREATE TABLE users (
        user_id INTEGER PRIMARY KEY,
        username TEXT NOT NULL
      );
      CREATE TABLE suppliers (
        supplier_id INTEGER PRIMARY KEY,
        user_id INTEGER NOT NULL
      );
      CREATE TABLE supplier_payouts (
        payout_id INTEGER PRIMARY KEY,
        supplier_id INTEGER NOT NULL,
        order_id INTEGER NOT NULL,
        commission_deducted REAL NOT NULL DEFAULT 0,
        platform_fee_deducted REAL NOT NULL DEFAULT 0,
        amount REAL NOT NULL DEFAULT 0,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE platform_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `);

    await db.run("INSERT INTO users VALUES (1, 'Customer'), (2, 'Supplier')");
    await db.run("INSERT INTO suppliers VALUES (1, 2)");
    await db.run("INSERT INTO orders VALUES (1, 'ORD-1', 1)");
    await db.run("INSERT INTO payments VALUES (1, 1, 'UPI', 'completed', 100, 'TX-1')");
    await db.run("INSERT INTO payments VALUES (2, 1, 'COD', 'failed', 50, 'TX-2')");
    await db.run("INSERT INTO payments VALUES (3, 1, 'CARD', 'processing', 25, 'TX-3')");
    await db.run("INSERT INTO refunds VALUES (1, 1, 'completed', 10, '2026-01-01')");
    await db.run("INSERT INTO supplier_payouts VALUES (1, 1, 1, 5, 2, 93, '2026-01-01')");
    await db.run("INSERT INTO platform_settings VALUES ('commission_percentage', '5')");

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
    assert.deepEqual(response.body.distribution, [{ payment_method: 'UPI', count: 1, total: 100 }]);
    assert.equal(response.body.refundRequests.length, 1);
    assert.equal(response.body.payouts.length, 1);
    assert.deepEqual(response.body.settings, [{ key: 'commission_percentage', value: '5' }]);
    console.log('Finance metrics aggregation test passed.');
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
