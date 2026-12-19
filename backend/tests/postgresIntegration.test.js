const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { Pool } = require('pg');
const { createPgAdapter } = require('../pgAdapter');
const { assertRequiredSchema } = require('../requiredSchema');
const { testConnection } = require('./testConnection');

const connectionString = process.env.PG_TEST_DATABASE_URL;
const projectRef = process.env.PG_TEST_PROJECT_REF;
const enabled = process.env.RUN_POSTGRES_INTEGRATION === 'true' && Boolean(connectionString && projectRef && process.env.PG_TEST_DATABASE_APPROVED === 'dedicated-non-production');
let pool;
let database;

before(async () => {
  if (!connectionString || !enabled) return;
  const target = testConnection({
    url: connectionString,
    projectRef,
    approved: process.env.PG_TEST_DATABASE_APPROVED,
  });
  pool = new Pool({ ...target, max: 1, connectionTimeoutMillis: 3000, statement_timeout: 5000, query_timeout: 6000 });
  database = createPgAdapter(pool);
  await database.get('SELECT 1 AS connected');
});
after(async () => { if (pool) await pool.end(); });

test('PostgreSQL integration tests require explicit isolated-database approval', { skip: !enabled }, async () => {
  const connection = await database.get('SELECT current_database() AS name, version() AS version');
  assert.match(connection.version, /PostgreSQL/i);
});

test('dedicated PostgreSQL schema satisfies runtime table and column checks', { skip: !enabled }, async () => {
  assert.equal(await assertRequiredSchema(database), true);
});

test('PostgreSQL temporary constraints and transaction commit/rollback work', { skip: !enabled }, async () => {
  await database.exec('CREATE TEMP TABLE codex_parent (id INTEGER PRIMARY KEY); CREATE TEMP TABLE codex_child (id INTEGER PRIMARY KEY, parent_id INTEGER REFERENCES codex_parent(id))');
  await database.withContext(async () => {
    await database.run('BEGIN');
    await database.run('INSERT INTO codex_parent(id) VALUES (?)', [1]);
    await database.run('INSERT INTO codex_child(id, parent_id) VALUES (?, ?)', [1, 1]);
    await database.run('COMMIT');
  });
  assert.equal(Number((await database.get('SELECT COUNT(*) AS count FROM codex_child')).count), 1);
  await database.withContext(async () => {
    await database.run('BEGIN');
    await database.run('INSERT INTO codex_parent(id) VALUES (?)', [2]);
    throw new Error('intentional rollback');
  }).catch(error => assert.match(error.message, /intentional rollback/));
  assert.equal(Number((await database.get('SELECT COUNT(*) AS count FROM codex_parent')).count), 1);
  await database.withContext(async () => {
    await database.run('BEGIN');
    await assert.rejects(database.run('INSERT INTO codex_child(id, parent_id) VALUES (?, ?)', [9, 999]), error => error.code === '23503');
    await database.run('ROLLBACK');
  });
});

test('PostgreSQL query and pool acquisition deadlines bound waits', { skip: !enabled }, async () => {
  await assert.rejects(database.getWithTimeout('SELECT pg_sleep(1)', [], 50));
  const client = await pool.connect();
  try {
    await assert.rejects(pool.connect(), /timeout exceeded when trying to connect/);
  } finally { client.release(); }
});

test('COD pickup rolls back failed stock writes, then converts a cart exactly once', { skip: !enabled }, async () => {
  const { createOrderController } = require('../controllers/orderController');
  for (const name of ['products','product_variants','product_shipping','inventory','inventory_movements',
    'cart','cart_items','orders','order_items','order_events','notifications','expo_push_tokens','platform_settings','alerts']) {
    await database.exec(`CREATE TEMP TABLE ${name} (LIKE public.${name} INCLUDING ALL)`);
  }
  await database.exec(`
    INSERT INTO products(product_id,supplier_id,category_id,product_name,description,cost_price,selling_price,product_status)
      VALUES (1,1,1,'Rice','Fixture',20,30,'active');
    INSERT INTO product_variants(variant_id,product_id,status) VALUES(1,1,'active');
    INSERT INTO inventory(variant_id,available_stock) VALUES (1,20);
    INSERT INTO cart(cart_id,user_id,status) VALUES (1,7,'active');
    INSERT INTO cart_items(cart_id,variant_id,quantity,unit_price) VALUES (1,1,2,30);
    ALTER TABLE inventory_movements ADD CONSTRAINT simulate_failure CHECK (false);
  `);
  const controller = createOrderController(database, async () => {});
  const [slot] = await require('../services/pickupService').options(database);
  assert.ok(slot, 'The fixture must offer a pickup slot');
  const place = async (userId = 7) => {
    const response = {
      status(code) { this.code = code; return this; },
      json(body) { this.body = body; },
    };
    await controller.placeOrder({ userId, body: {
      cart_id: 1, name: 'Fixture', phone: '9000000000', email: 'test@example.invalid',
      paymentMethod: 'COD', fulfillment_method: 'pickup', notes: 'Collect tomorrow',
      pickup_time: slot.pickup_time, pickup_date: slot.pickup_date,
    } }, response);
    return response;
  };
  assert.equal((await place(8)).code, 400);
  const failed = await place();
  assert.equal(failed.code, 500);
  assert.doesNotMatch(JSON.stringify(failed.body), /23514|simulate_failure|inventory_movements/);
  assert.equal((await database.get('SELECT status FROM cart')).status, 'active');
  assert.equal((await database.get('SELECT available_stock FROM inventory')).available_stock, 20);
  assert.equal((await database.all('SELECT order_id FROM orders')).length, 0);
  await database.exec('ALTER TABLE inventory_movements DROP CONSTRAINT simulate_failure');
  const placed = await place();
  assert.ok(placed.body.order_id, JSON.stringify(placed.body));
  assert.equal((await place()).code, 400);
  assert.equal((await database.get('SELECT available_stock FROM inventory')).available_stock, 18);
  assert.deepEqual(await database.all('SELECT notes FROM orders'), [{ notes: 'Collect tomorrow' }]);
  assert.equal((await database.all('SELECT * FROM cart_items')).length, 0);
});
