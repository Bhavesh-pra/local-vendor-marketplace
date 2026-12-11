const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { open } = require('sqlite');
const sqlite3 = require('sqlite3');
const { createPaymentController } = require('../controllers/paymentController');
const { createPaymentRoutes } = require('../routes/paymentRoutes');
const { createPayoutController } = require('../controllers/payoutController');

const secret = 'razorpay-test-key-secret';
const webhookSecret = 'razorpay-test-webhook-secret';
process.env.JWT_SECRET = 'razorpay-integration-tests-only-secret-'.repeat(2);

async function fixture(t) {
  const db = await open({ filename: ':memory:', driver: sqlite3.Database });
  t.after(() => db.close());
  await db.exec(`
    PRAGMA foreign_keys = OFF;
    CREATE TABLE users(user_id INTEGER PRIMARY KEY, username TEXT, role TEXT, status TEXT, session_version INTEGER DEFAULT 0);
    INSERT INTO users VALUES (12, 'Buyer', 'customer', 'active', 0);
    INSERT INTO users VALUES (13, 'OtherBuyer', 'customer', 'active', 0);
    CREATE TABLE orders(order_id INTEGER PRIMARY KEY, user_id INTEGER, order_number TEXT, status TEXT, payment_method TEXT, payment_status TEXT, total_amount REAL, customer_name TEXT, customer_email TEXT, customer_phone TEXT, updated_at TEXT);
    INSERT INTO orders VALUES (41, 12, 'ORD-TEST-41', 'pending', 'UPI', 'pending', 125.50, 'Buyer', 'buyer@example.com', '9876543210', NULL);
    INSERT INTO orders VALUES (42, 12, 'ORD-TEST-42', 'pending', 'UPI', 'pending', 89, 'Buyer', 'buyer@example.com', '9876543210', NULL);
    CREATE TABLE payments(payment_id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER, payment_method TEXT, status TEXT, amount REAL, transaction_reference TEXT UNIQUE, idempotency_key TEXT UNIQUE, gateway_outcome TEXT, failure_reason TEXT, provider TEXT, provider_order_id TEXT UNIQUE, provider_payment_id TEXT UNIQUE, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE payment_events(event_id INTEGER PRIMARY KEY AUTOINCREMENT, payment_id INTEGER, previous_state TEXT, new_state TEXT, actor TEXT, metadata TEXT);
    CREATE TABLE order_events(event_id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER, status TEXT, message TEXT);
    CREATE TABLE financial_events(event_id INTEGER PRIMARY KEY AUTOINCREMENT, entity_type TEXT, entity_id INTEGER, action TEXT, actor TEXT, metadata TEXT);
    CREATE TABLE analytics_events(id INTEGER PRIMARY KEY AUTOINCREMENT, event_name TEXT, user_id INTEGER, session_id TEXT, product_id INTEGER, category_id INTEGER, metadata TEXT);
    CREATE TABLE platform_settings(key TEXT PRIMARY KEY, value TEXT);
    INSERT INTO platform_settings VALUES ('checkout_settings', '{"codEnabled":true,"onlinePaymentsEnabled":true}');
    CREATE TABLE order_items(order_item_id INTEGER PRIMARY KEY, order_id INTEGER, supplier_id INTEGER, line_total REAL);
    CREATE TABLE supplier_payouts(payout_id INTEGER PRIMARY KEY AUTOINCREMENT, supplier_id INTEGER, order_id INTEGER, amount REAL, commission_deducted REAL, platform_fee_deducted REAL, status TEXT, timeline TEXT, idempotency_key TEXT UNIQUE);
    CREATE TABLE refunds(refund_id INTEGER PRIMARY KEY, payment_id INTEGER, idempotency_key TEXT, amount REAL, reason TEXT);
    CREATE TABLE wallet_transactions(id INTEGER PRIMARY KEY, user_id INTEGER, type TEXT, amount REAL, idempotency_key TEXT);
    CREATE TABLE razorpay_webhook_events(event_id TEXT PRIMARY KEY, event_type TEXT, processed_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE store_customers(store_customer_id INTEGER PRIMARY KEY, user_id INTEGER UNIQUE, udhari_enabled INTEGER NOT NULL DEFAULT 0, customer_name TEXT, phone TEXT);
    INSERT INTO store_customers VALUES (71, 12, 1, 'Buyer', '9876543210');
    CREATE TABLE udhari_entries(entry_id INTEGER PRIMARY KEY AUTOINCREMENT, store_customer_id INTEGER, entry_type TEXT, amount REAL, entry_date TEXT, due_date TEXT, note TEXT, reference TEXT, created_by INTEGER);
    INSERT INTO udhari_entries(store_customer_id,entry_type,amount,entry_date,note,created_by) VALUES (71,'debit',80,'2026-12-03','Shop credit',12);
    CREATE TABLE udhari_payment_intents(
      intent_id INTEGER PRIMARY KEY AUTOINCREMENT, store_customer_id INTEGER, user_id INTEGER, amount REAL,
      status TEXT NOT NULL DEFAULT 'created', idempotency_key TEXT NOT NULL UNIQUE,
      provider_order_id TEXT UNIQUE, provider_payment_id TEXT UNIQUE,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);
  const providerPayments = new Map();
  let orderSequence = 0;
  const razorpayClient = {
    orders: {
      create: async ({ amount, currency }) => {
        orderSequence += 1;
        return { id: `order_test_${orderSequence}`, amount, currency };
      }
    },
    payments: {
      fetch: async (id) => providerPayments.get(id)
    }
  };
  const prior = {
    NODE_ENV: process.env.NODE_ENV,
    RAZORPAY_ENABLED: process.env.RAZORPAY_ENABLED,
    RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID,
    RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET,
    RAZORPAY_WEBHOOK_SECRET: process.env.RAZORPAY_WEBHOOK_SECRET
  };
  Object.assign(process.env, {
    NODE_ENV: 'test', RAZORPAY_ENABLED: 'true', RAZORPAY_KEY_ID: 'rzp_test_example',
    RAZORPAY_KEY_SECRET: secret, RAZORPAY_WEBHOOK_SECRET: webhookSecret
  });
  t.after(() => {
    for (const [key, value] of Object.entries(prior)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  });

  const app = express();
  app.locals.database = db;
  app.use(express.json({
    verify: (req, res, rawBody) => {
      if (req.originalUrl === '/api/payments/webhook/razorpay') req.rawBody = Buffer.from(rawBody);
    }
  }));
  const payment = createPaymentController(db, { razorpayClient });
  app.use('/api/payments', createPaymentRoutes(db, payment, createPayoutController(db)));
  const token = jwt.sign({ userId: 12, role: 'customer', sessionVersion: 0 }, process.env.JWT_SECRET);
  const outsider = jwt.sign({ userId: 13, role: 'customer', sessionVersion: 0 }, process.env.JWT_SECRET);
  return { app, db, providerPayments, auth: `Bearer ${token}`, outsiderAuth: `Bearer ${outsider}` };
}

function checkoutSignature(orderId, paymentId) {
  return crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
}

test('Razorpay creates orders using server totals and confirms captured signatures', async (t) => {
  const { app, db, providerPayments, auth, outsiderAuth } = await fixture(t);
  const config = await request(app).get('/api/payments/config').expect(200);
  assert.equal(config.body.enabled, true);
  assert.equal(config.body.key_id, 'rzp_test_example');
  assert.equal(JSON.stringify(config.body).includes(secret), false);

  const initiated = await request(app).post('/api/payments/initiate').set('Authorization', auth)
    .set('x-idempotency-key', 'online-order-41').send({ order_id: 41, payment_method: 'UPI' }).expect(201);
  assert.equal(initiated.body.amount_paise, 12550);
  assert.equal(initiated.body.provider_order_id, 'order_test_1');
  assert.equal((await db.get("SELECT COUNT(*) AS count FROM analytics_events WHERE event_name = 'purchase_complete' AND user_id = 12")).count, 0);
  await request(app).post('/api/payments/initiate').set('Authorization', outsiderAuth)
    .set('x-idempotency-key', 'other-user-attempt').send({ order_id: 41, payment_method: 'UPI' }).expect(403);

  providerPayments.set('pay_test_1', {
    id: 'pay_test_1', order_id: 'order_test_1', amount: 12550, currency: 'INR', status: 'captured'
  });
  await request(app).post('/api/payments/verify/razorpay').set('Authorization', auth).send({
    razorpay_order_id: 'order_test_1', razorpay_payment_id: 'pay_test_1',
    razorpay_signature: checkoutSignature('order_test_1', 'pay_test_1')
  }).expect(200, { success: true, payment_status: 'paid', duplicate: false });
  await request(app).post('/api/payments/verify/razorpay').set('Authorization', outsiderAuth).send({
    razorpay_order_id: 'order_test_1', razorpay_payment_id: 'pay_test_1',
    razorpay_signature: checkoutSignature('order_test_1', 'pay_test_1')
  }).expect(403);

  const paidOrder = await db.get('SELECT payment_status, status FROM orders WHERE order_id = 41');
  assert.equal(paidOrder.payment_status, 'paid');
  assert.equal(paidOrder.status, 'confirmed');
  assert.equal((await db.get('SELECT status, provider_payment_id FROM payments WHERE order_id = 41')).status, 'completed');
  assert.equal((await db.get("SELECT COUNT(*) AS count FROM analytics_events WHERE event_name = 'purchase_complete' AND user_id = 12")).count, 1);

  await request(app).post('/api/payments/verify/razorpay').set('Authorization', auth).send({
    razorpay_order_id: 'order_test_1', razorpay_payment_id: 'pay_test_1', razorpay_signature: '0'.repeat(64)
  }).expect(400);
});

test('Razorpay webhook verifies raw body and deduplicates captured events', async (t) => {
  const { app, db, providerPayments, auth } = await fixture(t);
  const initiated = await request(app).post('/api/payments/initiate').set('Authorization', auth)
    .set('x-idempotency-key', 'online-order-42').send({ order_id: 42, payment_method: 'UPI' }).expect(201);
  assert.equal(initiated.body.provider_order_id, 'order_test_1');

  const failedPayload = JSON.stringify({
    event: 'payment.failed',
    payload: { payment: { entity: { id: 'pay_webhook_1', order_id: initiated.body.provider_order_id, amount: 8900, currency: 'INR', status: 'failed', error_description: 'Issuer declined the payment' } } }
  });
  const failedSignature = crypto.createHmac('sha256', webhookSecret).update(failedPayload).digest('hex');
  await request(app).post('/api/payments/webhook/razorpay').set('x-razorpay-signature', failedSignature)
    .set('x-razorpay-event-id', 'evt_failed_1').set('Content-Type', 'application/json').send(failedPayload).expect(200);
  assert.equal((await db.get('SELECT payment_status FROM orders WHERE order_id = 42')).payment_status, 'failed');

  const payload = JSON.stringify({
    event: 'payment.captured',
    payload: { payment: { entity: { id: 'pay_webhook_1', order_id: initiated.body.provider_order_id, amount: 8900, currency: 'INR', status: 'captured' } } }
  });
  const signature = crypto.createHmac('sha256', webhookSecret).update(payload).digest('hex');
  await request(app).post('/api/payments/webhook/razorpay').set('x-razorpay-signature', signature)
    .set('x-razorpay-event-id', 'evt_test_1').set('Content-Type', 'application/json').send(payload).expect(200);
  assert.equal((await db.get('SELECT payment_status FROM orders WHERE order_id = 42')).payment_status, 'paid');
  assert.equal((await db.get('SELECT provider_payment_id FROM payments WHERE order_id = 42')).provider_payment_id, 'pay_webhook_1');

  await request(app).post('/api/payments/webhook/razorpay').set('x-razorpay-signature', signature)
    .set('x-razorpay-event-id', 'evt_test_1').set('Content-Type', 'application/json').send(payload)
    .expect(200, { received: true, duplicate: true });

  const invalid = JSON.stringify({ event: 'payment.captured' });
  await request(app).post('/api/payments/webhook/razorpay').set('x-razorpay-signature', '0'.repeat(64))
    .set('x-razorpay-event-id', 'evt_invalid').set('Content-Type', 'application/json').send(invalid).expect(401);
  assert.equal(providerPayments.size, 0);
});

test('Udhari repayment enforces outstanding balance and settles idempotently', async (t) => {
  const { app, db, providerPayments, auth, outsiderAuth } = await fixture(t);
  const initiated = await request(app).post('/api/payments/udhari/initiate').set('Authorization', auth)
    .set('x-idempotency-key', 'udhari-repay-71').send({ amount: 60 }).expect(201);
  assert.equal(initiated.body.amount_paise, 6000);
  assert.equal(initiated.body.provider_order_id, 'order_test_1');
  const retry = await request(app).post('/api/payments/udhari/initiate').set('Authorization', auth)
    .set('x-idempotency-key', 'udhari-repay-71').send({ amount: 60 }).expect(200);
  assert.equal(retry.body.provider_order_id, initiated.body.provider_order_id);

  await request(app).post('/api/payments/udhari/initiate').set('Authorization', auth)
    .set('x-idempotency-key', 'udhari-over-balance').send({ amount: 81 }).expect(409);

  const proof = {
    razorpay_order_id: initiated.body.provider_order_id,
    razorpay_payment_id: 'pay_udhari_1',
    razorpay_signature: checkoutSignature(initiated.body.provider_order_id, 'pay_udhari_1')
  };
  await request(app).post('/api/payments/udhari/verify/razorpay').set('Authorization', outsiderAuth).send(proof).expect(403);
  await request(app).post('/api/payments/udhari/verify/razorpay').set('Authorization', auth)
    .send({ ...proof, razorpay_signature: '0'.repeat(64) }).expect(400);

  providerPayments.set('pay_udhari_1', {
    id: 'pay_udhari_1', order_id: initiated.body.provider_order_id, amount: 6000, currency: 'INR', status: 'captured'
  });
  await request(app).post('/api/payments/udhari/verify/razorpay').set('Authorization', auth).send(proof)
    .expect(200, { success: true, status: 'paid', duplicate: false });
  await request(app).post('/api/payments/udhari/verify/razorpay').set('Authorization', auth).send(proof)
    .expect(200, { success: true, status: 'paid', duplicate: true });

  const ledger = await db.get(`SELECT SUM(CASE WHEN entry_type IN ('debit','adjustment_debit') THEN amount ELSE -amount END) AS balance,
    SUM(CASE WHEN entry_type='credit' AND reference='pay_udhari_1' THEN 1 ELSE 0 END) AS repayment_count
    FROM udhari_entries WHERE store_customer_id=71`);
  assert.equal(Number(ledger.balance), 20);
  assert.equal(Number(ledger.repayment_count), 1);
  const intent = await db.get('SELECT status,provider_payment_id FROM udhari_payment_intents WHERE idempotency_key=?', ['udhari-repay-71']);
  assert.equal(intent.status, 'completed');
  assert.equal(intent.provider_payment_id, 'pay_udhari_1');
});
