const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Pool } = require('pg');
const { createPgAdapter } = require('../pgAdapter');
const { testConnection } = require('./testConnection');
const { createAdminController } = require('../controllers/adminController');

const connectionString = process.env.PG_TEST_DATABASE_URL;
const projectRef = process.env.PG_TEST_PROJECT_REF;
const enabled = process.env.RUN_POSTGRES_INTEGRATION === 'true' && Boolean(
  connectionString && projectRef && process.env.PG_TEST_DATABASE_APPROVED === 'dedicated-non-production'
);

test('supplier performance aggregates order states, quantities, and fulfillment times', { skip: !enabled }, async t => {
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

  const db = createPgAdapter(pool);
  await db.exec(`
    CREATE TEMP TABLE users (user_id INTEGER PRIMARY KEY, username TEXT NOT NULL, role TEXT NOT NULL);
    CREATE TEMP TABLE purchase_orders (
      po_id INTEGER PRIMARY KEY,
      supplier_id INTEGER NOT NULL,
      status TEXT NOT NULL,
      created_by INTEGER NOT NULL,
      created_at TIMESTAMPTZ NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL,
      sent_at TIMESTAMPTZ,
      acknowledged_at TIMESTAMPTZ,
      received_at TIMESTAMPTZ
    );
    CREATE TEMP TABLE purchase_order_items (
      po_item_id INTEGER PRIMARY KEY,
      po_id INTEGER NOT NULL,
      variant_id INTEGER NOT NULL,
      ordered_quantity INTEGER NOT NULL,
      received_quantity INTEGER NOT NULL
    );
  `);
  await db.run('INSERT INTO users (user_id, username, role) VALUES (?, ?, ?)', [10, 'supplier_1', 'supplier']);
  await db.run('INSERT INTO users (user_id, username, role) VALUES (?, ?, ?)', [11, 'supplier_2', 'supplier']);
  const orders = [
    [101, 10, 'RECEIVED', '2026-07-01 10:00:00+00', '2026-07-01 12:00:00+00', '2026-07-04 10:00:00+00'],
    [102, 10, 'CANCELLED', '2026-07-02 10:00:00+00', null, null],
    [103, 10, 'ACKNOWLEDGED', '2026-07-03 10:00:00+00', '2026-07-03 14:00:00+00', null],
  ];
  for (const [poId, supplierId, status, sentAt, acknowledgedAt, receivedAt] of orders) {
    await db.run(
      `INSERT INTO purchase_orders (po_id, supplier_id, status, created_by, created_at, updated_at, sent_at, acknowledged_at, received_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [poId, supplierId, status, 1, sentAt, receivedAt || sentAt, sentAt, acknowledgedAt, receivedAt]
    );
  }
  for (const [poItemId, poId, ordered, received] of [[201, 101, 100, 100], [202, 102, 50, 0], [203, 103, 80, 20]]) {
    await db.run(
      'INSERT INTO purchase_order_items (po_item_id, po_id, variant_id, ordered_quantity, received_quantity) VALUES (?, ?, ?, ?, ?)',
      [poItemId, poId, 1, ordered, received]
    );
  }

  const controller = createAdminController(db);
  let body;
  let statusCode = 200;
  const response = { status(code) { statusCode = code; return this; }, json(value) { body = value; return this; } };
  await controller.getSupplierPerformance({}, response);

  assert.equal(statusCode, 200);
  assert.ok(Array.isArray(body));
  const supplier1 = body.find(row => row.supplier_id === 10);
  assert.ok(supplier1);
  assert.equal(supplier1.total_purchase_orders, 3);
  assert.equal(supplier1.completed_purchase_orders, 1);
  assert.equal(supplier1.cancelled_purchase_orders, 1);
  assert.equal(supplier1.active_purchase_orders, 1);
  assert.equal(supplier1.fulfillment_rate, 0.3333);
  assert.equal(supplier1.quantity_ordered, 230);
  assert.equal(supplier1.quantity_received, 120);
  assert.equal(supplier1.fill_rate, 0.5217);
  assert.equal(supplier1.average_ack_hours, 3);
  assert.equal(supplier1.average_delivery_days, 3);

  const supplier2 = body.find(row => row.supplier_id === 11);
  assert.ok(supplier2);
  assert.equal(supplier2.total_purchase_orders, 0);
  assert.equal(supplier2.average_ack_hours, null);
  assert.equal(supplier2.average_delivery_days, null);
});
