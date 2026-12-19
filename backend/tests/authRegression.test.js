const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');
const { createPgAdapter } = require('../pgAdapter');
const { testConnection } = require('./testConnection');
const { authenticateHeader } = require('../middleware/authenticate');
const { createAdminRoutes } = require('../routes/adminRoutes');
const { createOrderController } = require('../controllers/orderController');
const { createPaymentController } = require('../controllers/paymentController');

const TEST_SECRET = 'auth-regression-test-secret-with-at-least-32-characters';
const connectionString = process.env.PG_TEST_DATABASE_URL;
const projectRef = process.env.PG_TEST_PROJECT_REF;
const enabled = process.env.RUN_POSTGRES_INTEGRATION === 'true' && Boolean(
  connectionString && projectRef && process.env.PG_TEST_DATABASE_APPROVED === 'dedicated-non-production'
);
const testUsers = [
  { user_id: 9, username: 'CustomerA', role: 'customer', status: 'active', session_version: 0 },
  { user_id: 10, username: 'SupplierA', role: 'supplier', status: 'active', session_version: 0 },
  { user_id: 101, username: 'CustomerB', role: 'customer', status: 'active', session_version: 0 },
  { user_id: 102, username: 'RevokedUser', role: 'customer', status: 'active', session_version: 1 },
  { user_id: 103, username: 'InactiveUser', role: 'customer', status: 'disabled', session_version: 0 },
  { user_id: 999, username: 'AdminUser', role: 'admin', status: 'active', session_version: 0 },
];

const createApplication = database => {
  const app = express();
  app.locals.database = database;

  const adminHandlers = new Proxy({
    getAnalytics: (_req, res) => res.status(200).json({ ok: true }),
    getSupplierAnalytics: (_req, res) => res.status(200).json({ ok: true }),
  }, {
    get(target, property) {
      if (property in target) return target[property];
      return (_req, res) => res.status(200).json({ ok: true });
    },
  });
  app.use(createAdminRoutes(adminHandlers));

  const orderController = createOrderController(database);
  app.get('/orders/:id', authenticateHeader, orderController.getOrder);

  const paymentController = createPaymentController(database);
  app.get('/api/payments/wallet/balance', authenticateHeader, paymentController.getWalletBalance);
  return app;
};

const makeToken = (userId, username, role, sessionVersion = 0) => jwt.sign(
  { userId, username, role, sessionVersion }, TEST_SECRET, { algorithm: 'HS256' },
);
const useTestSecret = t => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = TEST_SECRET;
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
};

const assertAuthFlows = async app => {
  const customerAToken = makeToken(9, 'CustomerA', 'customer');
  const supplierAToken = makeToken(10, 'SupplierA', 'supplier');
  const customerBToken = makeToken(101, 'CustomerB', 'customer');
  const adminToken = makeToken(999, 'AdminUser', 'admin');
  const customerPretendingToBeAdmin = makeToken(9, 'CustomerA', 'admin');
  const staleSessionToken = makeToken(102, 'RevokedUser', 'customer', 0);
  const inactiveUserToken = makeToken(103, 'InactiveUser', 'customer');

  const customerAdminResponse = await request(app).get('/admin/analytics').set('Authorization', `Bearer ${customerAToken}`);
  assert.equal(customerAdminResponse.status, 403);
  const supplierAdminResponse = await request(app).get('/admin/analytics').set('Authorization', `Bearer ${supplierAToken}`);
  assert.equal(supplierAdminResponse.status, 403);
  const adminResponse = await request(app).get('/admin/analytics').set('Authorization', `Bearer ${adminToken}`);
  assert.equal(adminResponse.status, 200);
  const spoofedAdmin = await request(app).get('/admin/analytics').set('Authorization', `Bearer ${customerPretendingToBeAdmin}`);
  assert.equal(spoofedAdmin.status, 403);

  const unauthenticatedWallet = await request(app).get('/api/payments/wallet/balance');
  assert.equal(unauthenticatedWallet.status, 401);
  const staleSession = await request(app).get('/api/payments/wallet/balance').set('Authorization', `Bearer ${staleSessionToken}`);
  assert.equal(staleSession.status, 401);
  const inactiveUser = await request(app).get('/api/payments/wallet/balance').set('Authorization', `Bearer ${inactiveUserToken}`);
  assert.equal(inactiveUser.status, 401);
  const wallet = await request(app).get('/api/payments/wallet/balance').set('Authorization', `Bearer ${customerAToken}`);
  assert.equal(wallet.status, 200);
  assert.equal(wallet.body.balance, 125.5);

  const customerBOrder = await request(app).get('/orders/1').set('Authorization', `Bearer ${customerBToken}`);
  assert.equal(customerBOrder.status, 403);
  const customerAOrder = await request(app).get('/orders/1').set('Authorization', `Bearer ${customerAToken}`);
  assert.equal(customerAOrder.status, 200);
  const adminOrder = await request(app).get('/orders/1').set('Authorization', `Bearer ${adminToken}`);
  assert.equal(adminOrder.status, 200);

  const customerSupplierAnalytics = await request(app).get('/admin/supplier/analytics').set('Authorization', `Bearer ${customerAToken}`);
  assert.equal(customerSupplierAnalytics.status, 403);
  const supplierAnalytics = await request(app).get('/admin/supplier/analytics').set('Authorization', `Bearer ${supplierAToken}`);
  assert.equal(supplierAnalytics.status, 200);
};

test('auth routes enforce roles, order ownership, and authenticated wallet access', async t => {
  useTestSecret(t);
  const database = {
    get: async (sql, params = []) => {
      if (sql.includes('FROM users WHERE user_id')) return testUsers.find(user => user.user_id === Number(params[0]));
      if (sql.includes('FROM orders WHERE order_id')) return { order_id: 1, user_id: 9, status: 'completed' };
      if (sql.includes('FROM wallet_transactions')) {
        const userId = Number(params[0]);
        return { balance: userId === 9 ? '125.50' : '8.00' };
      }
      throw new Error(`Unexpected auth regression test query: ${sql}`);
    },
    all: async sql => {
      if (sql.includes('FROM order_items oi')) return [];
      throw new Error(`Unexpected auth regression test list query: ${sql}`);
    },
  };
  await assertAuthFlows(createApplication(database));
});

test('PostgreSQL auth routes enforce user role, active session, order ownership, and wallet balance', { skip: !enabled }, async t => {
  useTestSecret(t);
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
    CREATE TEMP TABLE users (
      user_id INTEGER PRIMARY KEY,
      username TEXT NOT NULL,
      role TEXT NOT NULL,
      status TEXT NOT NULL,
      session_version INTEGER NOT NULL DEFAULT 0
    );
    CREATE TEMP TABLE orders (order_id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, status TEXT NOT NULL);
    CREATE TEMP TABLE order_items (
      product_snapshot JSONB,
      order_item_id INTEGER PRIMARY KEY,
      order_id INTEGER NOT NULL,
      variant_id INTEGER NOT NULL,
      quantity INTEGER NOT NULL,
      unit_price NUMERIC NOT NULL,
      line_total NUMERIC NOT NULL
    );
    CREATE TEMP TABLE product_variants (
      variant_id INTEGER PRIMARY KEY,
      product_id INTEGER NOT NULL,
      size TEXT,
      color TEXT
    );
    CREATE TEMP TABLE products (
      product_id INTEGER PRIMARY KEY,
      product_name TEXT NOT NULL,
      product_name_mr TEXT,
      image_url TEXT
    );
    CREATE TEMP TABLE wallet_transactions (
      id INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      amount NUMERIC NOT NULL
    );
  `);
  for (const user of testUsers) {
    await database.run(
      'INSERT INTO users (user_id, username, role, status, session_version) VALUES (?, ?, ?, ?, ?)',
      [user.user_id, user.username, user.role, user.status, user.session_version],
    );
  }
  await database.run('INSERT INTO orders (order_id, user_id, status) VALUES (?, ?, ?)', [1, 9, 'completed']);
  await database.run('INSERT INTO wallet_transactions (user_id, type, amount) VALUES (?, ?, ?)', [9, 'deposit', 125.5]);
  await assertAuthFlows(createApplication(database));
});
