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

const responseRecorder = () => {
  const response = {};
  response.status = code => { response.statusCode = code; return response; };
  response.json = body => { response.body = body; return response; };
  return response;
};

const mockDashboardDatabase = () => {
  const scalarRows = [
    { total: '100.00' }, { total: '180.00' }, { total: '180.00' }, { avg: '90.00' }, { total: '180.00' },
    { count: '5' }, { count: '1' }, { count: '0' }, { count: '1' }, { count: '2' }, { count: '1' },
    { count: '1' }, { count: '1' }, { count: '4' }, { count: '4' }, { count: '0' },
    { count: '2' }, { count: '1' }, { count: '1' }, { count: '1' }, { count: '1' },
  ];
  let scalarIndex = 0;
  let listIndex = 0;
  const listRows = [
    [{ id: 1, name: 'Prod 1', units_sold: '1', revenue: '100.00' }, { id: 2, name: 'Prod 2', units_sold: '1', revenue: '80.00' }],
    [{ id: 3, name: 'Prod 3', units_sold: '0', revenue: '0' }, { id: 4, name: 'Prod 4', units_sold: '0', revenue: '0' }],
    [{ id: 2, name: 'Prod 2', rating: '5.00', verified_reviews: '1' }],
    [{ id: 3, name: 'Prod 3', return_count: '1', return_rate: '1.0000' }],
  ];
  return {
    isPostgres: true,
    get: async () => scalarRows[scalarIndex++],
    all: async () => listRows[listIndex++],
  };
};

const assertDashboardResponse = body => {
  assert.equal(body.revenue.total_revenue, 180);
  assert.equal(body.revenue.revenue_today, 100);
  assert.equal(body.revenue.average_order_value, 90);
  assert.equal(body.orders.orders_today, 5);
  assert.equal(body.orders.pending_orders, 1);
  assert.equal(body.orders.shipped_orders, 1);
  assert.equal(body.orders.delivered_orders, 2);
  assert.equal(body.orders.cancelled_orders, 1);
  assert.equal(body.inventory.low_stock_products, 1);
  assert.equal(body.inventory.out_of_stock_products, 1);
  assert.equal(body.inventory.total_products, 4);
  assert.equal(body.inventory.active_products, 4);
  assert.equal(body.inventory.inactive_products, 0);
  assert.equal(body.returns.active_returns, 2);
  assert.equal(body.returns.pending_returns, 1);
  assert.equal(body.returns.approved_returns, 1);
  assert.equal(body.returns.completed_returns, 1);
  assert.equal(body.returns.rejected_returns, 1);
  assert.equal(body.products.best_selling_products.length, 2);
  assert.ok(body.products.worst_selling_products.some(product => product.id === 3));
  assert.ok(body.products.worst_selling_products.some(product => product.id === 4));
  assert.equal(body.products.highest_rated_products[0].rating, 5);
  assert.equal(body.products.most_returned_products[0].return_rate, 1);
  for (const value of [
    body.revenue.total_revenue,
    body.orders.orders_today,
    body.inventory.total_products,
    body.products.best_selling_products[0].units_sold,
    body.products.highest_rated_products[0].verified_reviews,
    body.products.most_returned_products[0].return_count,
  ]) assert.equal(typeof value, 'number');
};

test('dashboard stats preserve metrics and numeric response types from PostgreSQL aggregate results', async () => {
  const controller = createAdminController(mockDashboardDatabase());
  const response = responseRecorder();
  await controller.getDashboardStats({ role: 'admin', userId: 1 }, response);
  assert.equal(response.statusCode, undefined);
  assertDashboardResponse(response.body);
});

test('PostgreSQL dashboard stats calculate revenue, inventory, returns, and leaderboards', { skip: !enabled }, async t => {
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
    CREATE TEMP TABLE products (
      product_id INTEGER PRIMARY KEY,
      product_name TEXT NOT NULL,
      product_status TEXT NOT NULL
    );
    CREATE TEMP TABLE product_variants (
      variant_id INTEGER PRIMARY KEY,
      product_id INTEGER NOT NULL,
      sku TEXT NOT NULL,
      status TEXT NOT NULL
    );
    CREATE TEMP TABLE inventory (variant_id INTEGER PRIMARY KEY, available_stock INTEGER NOT NULL);
    CREATE TEMP TABLE orders (
      order_id INTEGER PRIMARY KEY,
      status TEXT NOT NULL,
      total_amount NUMERIC NOT NULL,
      placed_at TIMESTAMPTZ NOT NULL
    );
    CREATE TEMP TABLE order_items (
      order_item_id INTEGER PRIMARY KEY,
      order_id INTEGER NOT NULL,
      variant_id INTEGER NOT NULL,
      quantity INTEGER NOT NULL,
      line_total NUMERIC NOT NULL
    );
    CREATE TEMP TABLE returns (
      return_id INTEGER PRIMARY KEY,
      order_id INTEGER NOT NULL,
      order_item_id INTEGER NOT NULL,
      variant_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      request_type TEXT NOT NULL,
      reason_code TEXT NOT NULL,
      status TEXT NOT NULL
    );
    CREATE TEMP TABLE reviews (
      review_id INTEGER PRIMARY KEY,
      product_id INTEGER NOT NULL,
      rating NUMERIC NOT NULL,
      order_item_id INTEGER
    );
  `);

  await database.exec(`
    INSERT INTO products (product_id, product_name, product_status) VALUES
      (1, 'Prod 1', 'active'), (2, 'Prod 2', 'active'), (3, 'Prod 3', 'active'), (4, 'Prod 4', 'active');
    INSERT INTO product_variants (variant_id, product_id, sku, status) VALUES
      (1, 1, 'SKU-1', 'active'), (2, 2, 'SKU-2', 'active'),
      (3, 3, 'SKU-3', 'active'), (4, 4, 'SKU-4', 'active');
    INSERT INTO inventory (variant_id, available_stock) VALUES
      (1, 100), (2, 5), (3, 0), (4, 20);
    INSERT INTO orders (order_id, status, total_amount, placed_at) VALUES
      (1, 'completed', 100, CURRENT_TIMESTAMP),
      (2, 'completed', 80, CURRENT_TIMESTAMP - INTERVAL '3 days'),
      (3, 'cancelled', 60, CURRENT_TIMESTAMP),
      (4, 'returned', 60, CURRENT_TIMESTAMP),
      (5, 'pending', 50, CURRENT_TIMESTAMP),
      (6, 'out_for_delivery', 110, CURRENT_TIMESTAMP);
    INSERT INTO order_items (order_item_id, order_id, variant_id, quantity, line_total) VALUES
      (1, 1, 1, 1, 100), (2, 2, 2, 1, 80),
      (3, 3, 3, 1, 60), (4, 4, 3, 1, 60),
      (5, 5, 1, 1, 50), (6, 6, 2, 1, 110);
    INSERT INTO reviews (review_id, product_id, rating, order_item_id) VALUES
      (1, 2, 5, 2);
    INSERT INTO returns (return_id, order_id, order_item_id, variant_id, user_id, request_type, reason_code, status) VALUES
      (1, 4, 4, 3, 1, 'return', 'DAMAGED_ITEM', 'REQUESTED'),
      (2, 1, 1, 1, 1, 'return', 'DAMAGED_ITEM', 'REJECTED'),
      (3, 1, 1, 1, 1, 'return', 'DAMAGED_ITEM', 'REFUND_COMPLETED'),
      (4, 1, 1, 1, 1, 'return', 'DAMAGED_ITEM', 'APPROVED');
  `);

  const controller = createAdminController(database);
  const response = responseRecorder();
  await controller.getDashboardStats({ role: 'admin', userId: 1 }, response);
  assert.equal(response.statusCode, undefined);
  assertDashboardResponse(response.body);
});
