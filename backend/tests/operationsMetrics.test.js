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

const expectedMetricsRows = () => [
  {
    variant_id: 1, sku: 'SKU-FAST', product_name: 'Operations Product',
    size: null, color: null, current_stock: '10', units_sold_90d: '45',
    net_change_90d: '10', returned_units: '0', sold_units: '45',
  },
  {
    variant_id: 2, sku: 'SKU-SLOW', product_name: 'Operations Product',
    size: null, color: null, current_stock: '100', units_sold_90d: '5',
    net_change_90d: '-5', returned_units: '0', sold_units: '5',
  },
  {
    variant_id: 3, sku: 'SKU-HIGHRETURN', product_name: 'Operations Product',
    size: null, color: null, current_stock: '10', units_sold_90d: '10',
    net_change_90d: '0', returned_units: '3', sold_units: '10',
  },
];

test('operations metrics normalize PostgreSQL aggregate strings before computing rates', async () => {
  const controller = createAdminController({ isPostgres: true, all: async () => expectedMetricsRows() });
  const response = responseRecorder();
  await controller.getOperationsMetrics({}, response);

  assert.equal(response.statusCode, undefined);
  const fast = response.body.find(row => row.sku === 'SKU-FAST');
  assert.equal(fast.inventory_turnover, 9);
  assert.equal(fast.flags.includes('FAST_MOVING'), true);
  const slow = response.body.find(row => row.sku === 'SKU-SLOW');
  assert.equal(slow.inventory_turnover, 0.0488);
  assert.equal(slow.flags.includes('SLOW_MOVING'), true);
  const highReturn = response.body.find(row => row.sku === 'SKU-HIGHRETURN');
  assert.equal(highReturn.return_rate, 0.3);
  assert.equal(highReturn.sell_through_rate, 0.5);
  assert.equal(highReturn.flags.includes('HIGH_RETURN_RATE'), true);
});

test('PostgreSQL operations metrics compute turnover and return flags from isolated data', { skip: !enabled }, async t => {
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
      size TEXT,
      color TEXT
    );
    CREATE TEMP TABLE inventory (variant_id INTEGER PRIMARY KEY, available_stock INTEGER NOT NULL);
    CREATE TEMP TABLE orders (order_id INTEGER PRIMARY KEY, status TEXT NOT NULL, placed_at TIMESTAMPTZ NOT NULL);
    CREATE TEMP TABLE order_items (
      order_item_id INTEGER PRIMARY KEY,
      order_id INTEGER NOT NULL,
      variant_id INTEGER NOT NULL,
      quantity INTEGER NOT NULL
    );
    CREATE TEMP TABLE inventory_movements (
      variant_id INTEGER NOT NULL,
      quantity_change INTEGER NOT NULL,
      created_at TIMESTAMPTZ NOT NULL
    );
    CREATE TEMP TABLE returns (order_item_id INTEGER NOT NULL, variant_id INTEGER NOT NULL);
  `);

  await database.exec(`
    INSERT INTO products (product_id, product_name, product_status) VALUES (1, 'Operations Product', 'active');
    INSERT INTO product_variants (variant_id, product_id, sku) VALUES
      (1, 1, 'SKU-FAST'), (2, 1, 'SKU-SLOW'), (3, 1, 'SKU-HIGHRETURN');
    INSERT INTO inventory (variant_id, available_stock) VALUES (1, 10), (2, 100), (3, 10);
    INSERT INTO orders (order_id, status, placed_at) VALUES
      (1, 'completed', CURRENT_TIMESTAMP - INTERVAL '10 days');
    INSERT INTO order_items (order_item_id, order_id, variant_id, quantity) VALUES
      (1, 1, 1, 45), (2, 1, 2, 5), (3, 1, 3, 3), (4, 1, 3, 7);
    INSERT INTO inventory_movements (variant_id, quantity_change, created_at) VALUES
      (1, 50, CURRENT_TIMESTAMP - INTERVAL '10 days'),
      (1, -45, CURRENT_TIMESTAMP - INTERVAL '5 days'),
      (1, 5, CURRENT_TIMESTAMP - INTERVAL '2 days'),
      (2, -5, CURRENT_TIMESTAMP - INTERVAL '15 days');
    INSERT INTO returns (order_item_id, variant_id) VALUES (3, 3);
  `);

  const controller = createAdminController(database);
  const response = responseRecorder();
  await controller.getOperationsMetrics({}, response);
  assert.equal(response.statusCode, undefined);
  assert.equal(Array.isArray(response.body), true);

  const fast = response.body.find(row => row.sku === 'SKU-FAST');
  assert.equal(fast.inventory_turnover, 9);
  assert.equal(fast.flags.includes('FAST_MOVING'), true);
  const slow = response.body.find(row => row.sku === 'SKU-SLOW');
  assert.ok(Math.abs(slow.inventory_turnover - 0.0488) < 0.0001);
  assert.equal(slow.flags.includes('SLOW_MOVING'), true);
  const highReturn = response.body.find(row => row.sku === 'SKU-HIGHRETURN');
  assert.equal(highReturn.return_rate, 0.3);
  assert.equal(highReturn.sell_through_rate, 0.5);
  assert.equal(highReturn.flags.includes('HIGH_RETURN_RATE'), true);
});
