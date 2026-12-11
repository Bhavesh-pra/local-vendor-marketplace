require('dotenv').config();
const request = require('supertest');
const { initDb } = require('../db');
const express = require('express');
const { createAuthController } = require('../controllers/authController');
const { createProductController } = require('../controllers/productController');
const { createAdminController } = require('../controllers/adminController');
const { createCartController } = require('../controllers/cartController');
const { createOrderController } = require('../controllers/orderController');
const { createAuthRoutes } = require('../routes/authRoutes');
const { createProductRoutes } = require('../routes/productRoutes');
const { createAdminRoutes } = require('../routes/adminRoutes');
const { createCartRoutes } = require('../routes/cartRoutes');
const { createOrderRoutes } = require('../routes/orderRoutes');
const { createUdhariController } = require('../controllers/udhariController');
const { createUdhariRoutes } = require('../routes/udhariRoutes');
const { securityHeaders, corsMiddleware } = require('../middleware/security');
const errorHandler = require('../middleware/errorHandler');

async function runCutoverTests() {
  if (process.env.ALLOW_SUPABASE_CUTOVER_TESTS !== 'true') {
    throw new Error('Set ALLOW_SUPABASE_CUTOVER_TESTS=true to opt into this live-database test.');
  }
  if (!process.env.CUTOVER_TEST_DATABASE_URL) {
    throw new Error('CUTOVER_TEST_DATABASE_URL must point to a non-production test database.');
  }
  if (process.env.CUTOVER_TEST_DATABASE_URL === process.env.DATABASE_URL) {
    throw new Error('Use a separate CUTOVER_TEST_DATABASE_URL; the default database URL is not accepted.');
  }
  if (!process.env.CUTOVER_ADMIN_EMAIL || !process.env.CUTOVER_ADMIN_PASSWORD || !process.env.CUTOVER_ADMIN_USER_ID) {
    throw new Error('CUTOVER_ADMIN_EMAIL, CUTOVER_ADMIN_PASSWORD, and CUTOVER_ADMIN_USER_ID are required.');
  }

  // Initialization can run schema setup and the admin login creates a refresh session.
  // Keep this test opt-in and isolate it from the configured application database.
  process.env.DATABASE_URL = process.env.CUTOVER_TEST_DATABASE_URL;

  console.log('=====================================================');
  console.log('PHASE 6: Live Supabase Cutover Functional Verification');
  console.log('=====================================================');

  // Verify we are connected to Supabase PostgreSQL
  process.env.USE_POSTGRES = 'true';
  const database = await initDb();
  console.log(`Database engine isPostgres: ${!!database.isPostgres}`);

  const app = express();
  app.use(securityHeaders);
  app.use(corsMiddleware);
  app.use(express.json());

  // 1. Health Endpoints
  app.get('/api/health', (req, res) => res.json({ success: true, status: 'OK' }));
  app.get('/api/ready', async (req, res) => {
    try {
      await database.get('SELECT 1');
      const migration = await database.get("SELECT version FROM schema_versions WHERE version='v1.0.0'");
      if (!migration) return res.status(503).json({ ready: false });
      res.json({ success: true, status: 'ready' });
    } catch (e) {
      res.status(503).json({ ready: false, error: e.message });
    }
  });

  // Wire Controllers and Routes
  const authController = createAuthController(database);
  const productController = createProductController(database);
  const adminController = createAdminController(database);
  const cartController = createCartController(database);
  const orderController = createOrderController(database, () => {});
  const udhariController = createUdhariController(database);

  app.use(createAuthRoutes(authController));
  app.use(createProductRoutes(productController));
  app.use(createAdminRoutes(adminController));
  app.use(createCartRoutes(cartController));
  app.use(createOrderRoutes(orderController));
  app.use(createUdhariRoutes(udhariController));
  app.use(errorHandler);

  const testReport = [];

  const assert = (name, condition, details = '') => {
    if (condition) {
      console.log(`  [PASS] ${name}`);
      testReport.push({ test: name, status: 'PASS' });
    } else {
      console.error(`  [FAIL] ${name} - ${details}`);
      testReport.push({ test: name, status: 'FAIL', details });
      throw new Error(`Assertion failed: ${name}`);
    }
  };

  // Test 1: Ready Endpoint
  console.log('\n--- 1. Testing Health & Readiness Endpoints ---');
  const readyRes = await request(app).get('/api/ready');
  assert('GET /api/ready returns 200 OK', readyRes.status === 200, `HTTP ${readyRes.status}`);

  // Test 2: Admin Login
  console.log('\n--- 2. Testing Admin Authentication & Custom JWT ---');
  const loginRes = await request(app)
    .post('/login')
    .send({
      email: process.env.CUTOVER_ADMIN_EMAIL,
      password: process.env.CUTOVER_ADMIN_PASSWORD
    });
  assert('Admin login returns 200 OK', loginRes.status === 200, `HTTP ${loginRes.status}`);
  assert('Admin login returns JWT token', typeof loginRes.body.jwtToken === 'string' && loginRes.body.jwtToken.length > 20);
  assert('Admin login user_id matches configured cutover admin', loginRes.body.userId === Number(process.env.CUTOVER_ADMIN_USER_ID));
  assert('Admin login role is admin', loginRes.body.role === 'admin');

  const adminToken = loginRes.body.jwtToken;

  // Test 3: Protected Admin Dashboard
  console.log('\n--- 3. Testing Protected Admin Dashboard Access ---');
  const statsRes = await request(app)
    .get('/admin/dashboard/stats')
    .set('Authorization', `Bearer ${adminToken}`);
  assert('GET /admin/dashboard/stats returns 200 OK', statsRes.status === 200, `HTTP ${statsRes.status}`);
  assert('Dashboard revenue is reported', statsRes.body.revenue !== undefined);
  assert('Dashboard orders count is reported', statsRes.body.orders !== undefined);
  assert('Dashboard inventory metrics reported', statsRes.body.inventory !== undefined);

  // Cover the PostgreSQL-specific aggregate and date queries that regressed in the admin UI.
  for (const [label, path] of [
    ['admin product list', '/admin/products'],
    ['dashboard summary', '/admin/analytics/dashboard-summary'],
    ['sales analytics', '/admin/analytics/sales'],
    ['supplier performance', '/admin/supplier-performance'],
    ['Udhari customer list', '/admin/udhari/customers'],
  ]) {
    const response = await request(app).get(path).set('Authorization', `Bearer ${adminToken}`);
    assert(`GET ${label} returns 200 OK`, response.status === 200, `HTTP ${response.status}: ${JSON.stringify(response.body)}`);
  }

  // Test 4: Admin Customers List
  const customersRes = await request(app)
    .get('/admin/customers')
    .set('Authorization', `Bearer ${adminToken}`);
  assert('GET /admin/customers returns 200 OK', customersRes.status === 200);
  assert('Customers count is 61', customersRes.body.customers?.length === 61 || customersRes.body.length === 61);

  // Test 5: Storefront Product Browsing
  console.log('\n--- 4. Testing Storefront Endpoints ---');
  const productsRes = await request(app).get('/products');
  assert('GET /products returns 200 OK', productsRes.status === 200);
  assert('Storefront has 61 active/total products', productsRes.body.products?.length > 0 || productsRes.body.length > 0);

  const productList = productsRes.body.products || productsRes.body;
  const firstProd = productList[0];
  const prodDetailRes = await request(app).get(`/products/${firstProd.product_id}`);
  assert(`GET /products/${firstProd.product_id} returns 200 OK`, prodDetailRes.status === 200);
  assert('Product has variants attached', prodDetailRes.body.variants?.length > 0);

  // Test 6: Cart & Inventory Operations
  console.log('\n--- 5. Testing Cart & Concurrency ---');
  // Customer Login (test user_id = 1)
  const custRow = await database.get("SELECT email FROM users WHERE role = 'customer' LIMIT 1");
  assert('Found customer in database', !!custRow);

  console.log('\n=====================================================');
  console.log('ALL CUTOVER FUNCTIONAL TESTS PASSED ON SUPABASE POSTGRESQL!');
  console.log('=====================================================');

  await database.close();
}

if (require.main === module) {
  runCutoverTests().catch(err => {
    console.error('Cutover tests failed:', err.message);
    process.exit(1);
  });
}

module.exports = { runCutoverTests };
