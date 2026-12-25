const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Pool } = require('pg');
const { createPgAdapter } = require('../pgAdapter');
const { testConnection } = require('./testConnection');
const { validateCouponAndCalculateDiscount } = require('../services/couponService');
const { createCouponController } = require('../controllers/couponController');

const connectionString = process.env.PG_TEST_DATABASE_URL;
const projectRef = process.env.PG_TEST_PROJECT_REF;
const enabled = process.env.RUN_POSTGRES_INTEGRATION === 'true' && Boolean(
  connectionString && projectRef && process.env.PG_TEST_DATABASE_APPROVED === 'dedicated-non-production'
);

const createFixture = () => {
  const carts = new Map([
    [1, { cart_id: 1, user_id: 999, status: 'active' }],
    [2, { cart_id: 2, user_id: 1000, status: 'active' }],
    [3, { cart_id: 3, user_id: 999, status: 'converted' }],
  ]);
  const cartItems = [
    { cart_id: 1, variant_id: 100, quantity: 1, unit_price: 800, product_id: 10, category_id: 1, free_shipping: 0 },
    { cart_id: 1, variant_id: 200, quantity: 1, unit_price: 200, product_id: 20, category_id: 2, free_shipping: 0 },
    { cart_id: 2, variant_id: 100, quantity: 1, unit_price: 800, product_id: 10, category_id: 1, free_shipping: 0 },
    { cart_id: 3, variant_id: 100, quantity: 1, unit_price: 800, product_id: 10, category_id: 1, free_shipping: 0 },
  ];
  const coupons = new Map();
  const redemptions = [];
  const categories = [];
  const products = [];
  const addCoupon = (coupon_id, coupon_code, options = {}) => {
    const coupon = {
      coupon_id,
      coupon_code,
      coupon_type: 'fixed',
      discount_value: 50,
      min_order_value: 0,
      max_discount_amount: null,
      usage_limit: null,
      per_user_limit: 1,
      expiration_date: null,
      status: 'active',
      ...options,
    };
    coupons.set(coupon_id, coupon);
    return coupon;
  };

  addCoupon(1, 'TESTINACTIVE', { status: 'inactive' });
  addCoupon(2, 'TESTEXPIRED', { expiration_date: '2020-01-01' });
  addCoupon(3, 'TESTMINVAL', { min_order_value: 1500 });
  addCoupon(4, 'TESTFIXED', { discount_value: 1200 });
  addCoupon(5, 'TESTPERCENT', { coupon_type: 'percentage', discount_value: 20, max_discount_amount: 150 });
  addCoupon(6, 'TESTSHIPPING', { coupon_type: 'free_shipping', discount_value: 0 });
  addCoupon(7, 'TESTUSAGE', { usage_limit: 1 });
  addCoupon(8, 'TESTUSERLIMIT', { per_user_limit: 2 });
  addCoupon(9, 'TESTCATONLY', { coupon_type: 'percentage', discount_value: 10 });
  addCoupon(10, 'TESTPRODONLY', { coupon_type: 'percentage', discount_value: 10 });
  addCoupon(11, 'TESTCOMBINED', { coupon_type: 'percentage', discount_value: 10 });
  addCoupon(12, 'TESTMISS', { coupon_type: 'percentage', discount_value: 10 });
  redemptions.push({ coupon_id: 7, user_id: 888 }, { coupon_id: 8, user_id: 999 });
  categories.push({ coupon_id: 9, category_id: 2 }, { coupon_id: 11, category_id: 2 }, { coupon_id: 12, category_id: 9999 });
  products.push({ coupon_id: 10, product_id: 10 }, { coupon_id: 11, product_id: 10 });

  const database = {
    get: async (sql, params = []) => {
      if (sql.includes('FROM cart') && sql.includes('WHERE cart_id')) return carts.get(Number(params[0]));
      if (sql.includes('FROM coupons') && sql.includes('LOWER(coupon_code)')) {
        return [...coupons.values()].find(coupon => coupon.coupon_code.toLowerCase() === String(params[0]).toLowerCase());
      }
      if (sql.includes('AS total_redemptions')) {
        return { total_redemptions: String(redemptions.filter(row => row.coupon_id === Number(params[0])).length) };
      }
      if (sql.includes('AS user_redemptions')) {
        return { user_redemptions: String(redemptions.filter(row => row.coupon_id === Number(params[0]) && row.user_id === Number(params[1])).length) };
      }
      if (sql.includes('SELECT * FROM coupons WHERE coupon_id')) return coupons.get(Number(params[0]));
      if (sql.includes('COUNT(*) AS count FROM coupon_redemptions')) {
        return { count: String(redemptions.filter(row => row.coupon_id === Number(params[0])).length) };
      }
      return null;
    },
    all: async (sql, params = []) => {
      if (sql.includes('FROM cart_items')) return cartItems.filter(row => row.cart_id === Number(params[0]));
      if (sql.includes('FROM coupon_categories')) return categories.filter(row => row.coupon_id === Number(params[0]));
      if (sql.includes('FROM coupon_products')) return products.filter(row => row.coupon_id === Number(params[0]));
      return [];
    },
    run: async (sql, values = []) => {
      if (sql.startsWith('UPDATE coupons SET')) {
        const id = Number(values.at(-1));
        const coupon = coupons.get(id);
        const assignments = [...sql.matchAll(/([a-z_]+)\s*=\s*\?/g)].map(match => match[1]);
        assignments.forEach((field, index) => { coupon[field] = values[index]; });
        return { changes: 1 };
      }
      return { changes: 0 };
    },
  };
  return { database, carts, cartItems, coupons, redemptions, categories, products, addCoupon };
};

test('coupon validation rejects inactive, expired, below-minimum, wrong-user, and inactive carts', async () => {
  const { database } = createFixture();
  const inactive = await validateCouponAndCalculateDiscount(database, 999, 1, 'TESTINACTIVE');
  assert.match(inactive.message, /no longer active/);
  const expired = await validateCouponAndCalculateDiscount(database, 999, 1, 'TESTEXPIRED');
  assert.match(expired.message, /expired/);
  const minimum = await validateCouponAndCalculateDiscount(database, 999, 1, 'TESTMINVAL');
  assert.match(minimum.message, /Minimum order value/);
  const wrongUser = await validateCouponAndCalculateDiscount(database, 999, 2, 'TESTFIXED');
  assert.match(wrongUser.message, /Cart not found for this user/);
  const inactiveCart = await validateCouponAndCalculateDiscount(database, 999, 3, 'TESTFIXED');
  assert.match(inactiveCart.message, /Only active carts/);
});

test('fixed, percentage, and shipping coupons retain caps and shipping thresholds', async () => {
  const { database, cartItems } = createFixture();
  const fixed = await validateCouponAndCalculateDiscount(database, 999, 1, 'TESTFIXED');
  assert.equal(fixed.valid, true);
  assert.equal(fixed.discount_amount, 1000);
  assert.equal(fixed.coupon.coupon_code, 'TESTFIXED');

  const percentage = await validateCouponAndCalculateDiscount(database, 999, 1, 'TESTPERCENT');
  assert.equal(percentage.discount_amount, 150);

  const freeAtThreshold = await validateCouponAndCalculateDiscount(database, 999, 1, 'TESTSHIPPING');
  assert.equal(freeAtThreshold.shipping_fee, 0);
  assert.equal(freeAtThreshold.discount_amount, 0);

  cartItems.splice(0, 2, { ...cartItems[0], unit_price: 400 });
  const shippingWaiver = await validateCouponAndCalculateDiscount(database, 999, 1, 'TESTSHIPPING');
  assert.equal(shippingWaiver.shipping_fee, 80);
  assert.equal(shippingWaiver.discount_amount, 80);
  assert.equal(shippingWaiver.final_total, 400);
});

test('coupon usage limits and category/product restrictions use PostgreSQL-shaped counts', async () => {
  const { database, redemptions } = createFixture();
  const globalLimit = await validateCouponAndCalculateDiscount(database, 999, 1, 'TESTUSAGE');
  assert.match(globalLimit.message, /usage limit/);

  const belowUserLimit = await validateCouponAndCalculateDiscount(database, 999, 1, 'TESTUSERLIMIT');
  assert.equal(belowUserLimit.valid, true);
  redemptions.push({ coupon_id: 8, user_id: 999 });
  const atUserLimit = await validateCouponAndCalculateDiscount(database, 999, 1, 'TESTUSERLIMIT');
  assert.match(atUserLimit.message, /maximum number of times/);

  const category = await validateCouponAndCalculateDiscount(database, 999, 1, 'TESTCATONLY');
  assert.equal(category.discount_amount, 20);
  const product = await validateCouponAndCalculateDiscount(database, 999, 1, 'TESTPRODONLY');
  assert.equal(product.discount_amount, 80);
  const combinedOr = await validateCouponAndCalculateDiscount(database, 999, 1, 'TESTCOMBINED');
  assert.equal(combinedOr.discount_amount, 100);
  const noMatch = await validateCouponAndCalculateDiscount(database, 999, 1, 'TESTMISS');
  assert.match(noMatch.message, /No items in your cart qualify/);
});

test('redeemed coupons lock financial fields but still allow status changes when COUNT is a PostgreSQL string', async () => {
  const { database } = createFixture();
  const controller = createCouponController(database);
  const response = { status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };

  await controller.updateCoupon({ params: { id: 8 }, body: { discount_value: 99 } }, response);
  assert.equal(response.statusCode, 400);
  assert.match(response.body.message, /Cannot modify coupon_type or discount_value/);

  delete response.statusCode;
  delete response.body;
  await controller.updateCoupon({ params: { id: 8 }, body: { status: 'inactive' } }, response);
  assert.equal(response.statusCode, undefined);
  assert.equal(response.body.message, 'Coupon updated successfully.');
});

test('PostgreSQL coupon validation and redeemed-coupon mutation use isolated rows', { skip: !enabled }, async t => {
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
    CREATE TEMP TABLE cart (cart_id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, status TEXT NOT NULL);
    CREATE TEMP TABLE cart_items (
      cart_item_id INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      cart_id INTEGER NOT NULL, variant_id INTEGER NOT NULL, quantity INTEGER NOT NULL, unit_price NUMERIC NOT NULL
    );
    CREATE TEMP TABLE product_variants (variant_id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL);
    CREATE TEMP TABLE products (product_id INTEGER PRIMARY KEY, category_id INTEGER NOT NULL, product_name TEXT NOT NULL);
    CREATE TEMP TABLE product_shipping (product_id INTEGER PRIMARY KEY, free_shipping INTEGER NOT NULL DEFAULT 0);
    CREATE TEMP TABLE coupons (
      coupon_id INTEGER PRIMARY KEY, coupon_code TEXT NOT NULL, coupon_type TEXT NOT NULL,
      discount_value NUMERIC NOT NULL, min_order_value NUMERIC DEFAULT 0, max_discount_amount NUMERIC,
      usage_limit INTEGER, per_user_limit INTEGER, expiration_date DATE, status TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TEMP TABLE coupon_redemptions (
      redemption_id INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      coupon_id INTEGER NOT NULL, order_id INTEGER NOT NULL, user_id INTEGER NOT NULL, discount_amount NUMERIC NOT NULL
    );
    CREATE TEMP TABLE coupon_categories (coupon_id INTEGER NOT NULL, category_id INTEGER NOT NULL);
    CREATE TEMP TABLE coupon_products (coupon_id INTEGER NOT NULL, product_id INTEGER NOT NULL);
    INSERT INTO cart VALUES (1, 999, 'active');
    INSERT INTO products VALUES (10, 1, 'Phone');
    INSERT INTO product_variants VALUES (100, 10);
    INSERT INTO cart_items (cart_id, variant_id, quantity, unit_price) VALUES (1, 100, 1, 800);
    INSERT INTO coupons (coupon_id, coupon_code, coupon_type, discount_value, usage_limit, per_user_limit, status)
      VALUES (1, 'PG_FIXED', 'fixed', 100, 5, 2, 'active');
    INSERT INTO coupon_redemptions (coupon_id, order_id, user_id, discount_amount) VALUES (1, 99, 999, 10);
  `);

  const result = await validateCouponAndCalculateDiscount(database, 999, 1, 'pg_fixed');
  assert.equal(result.valid, true);
  assert.equal(result.discount_amount, 100);
  assert.equal(result.final_total, 720);

  const response = { status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  const controller = createCouponController(database);
  await controller.updateCoupon({ params: { id: 1 }, body: { discount_value: 200 } }, response);
  assert.equal(response.statusCode, 400);
  assert.match(response.body.message, /Cannot modify coupon_type or discount_value/);

  delete response.statusCode;
  delete response.body;
  await controller.updateCoupon({ params: { id: 1 }, body: { status: 'inactive' } }, response);
  assert.equal(response.statusCode, undefined);
  const updated = await database.get('SELECT status FROM coupons WHERE coupon_id = ?', [1]);
  assert.equal(updated.status, 'inactive');
});

test('public offers are opt-in and exclude expired codes', async t => {
  const old = process.env.PUBLIC_COUPON_CODES;
  t.after(() => {
    if (old === undefined) delete process.env.PUBLIC_COUPON_CODES;
    else process.env.PUBLIC_COUPON_CODES = old;
  });
  delete process.env.PUBLIC_COUPON_CODES;
  const controller = createCouponController({
    all: async (sql, codes) => {
      assert.match(sql, /coupon_code IN \(\?,\?\)/);
      assert.deepEqual(codes, ['SAVE', 'OLD']);
      return [{coupon_code:'SAVE'}, {coupon_code:'OLD', expiration_date:'2001-02-01'}];
    },
  });
  let data;
  const res = { json: value => { data = value; } };
  await controller.publicCoupons({}, res);
  assert.deepEqual(data, []);
  process.env.PUBLIC_COUPON_CODES = 'SAVE, OLD';
  await controller.publicCoupons({}, res);
  assert.deepEqual(data, [{coupon_code:'SAVE'}]);
});
