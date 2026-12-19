const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createPaymentController } = require('../controllers/paymentController');

const readBackendFile = relativePath => fs.readFileSync(path.join(__dirname, '..', relativePath), 'utf8');
const responseRecorder = () => {
  const response = {};
  response.status = code => { response.statusCode = code; return response; };
  response.json = body => { response.body = body; return response; };
  return response;
};

test('COD collection controller denies non-admins and requires an order id before database access', async () => {
  let databaseCalls = 0;
  const controller = createPaymentController({ get: async () => { databaseCalls++; } });

  const customerResponse = responseRecorder();
  await controller.markCodCollected({ role: 'customer', body: { order_id: 1 } }, customerResponse);
  assert.equal(customerResponse.statusCode, 403);

  const missingOrderResponse = responseRecorder();
  await controller.markCodCollected({ role: 'admin', body: {} }, missingOrderResponse);
  assert.equal(missingOrderResponse.statusCode, 400);
  assert.equal(missingOrderResponse.body.message, 'order_id is required');
  assert.equal(databaseCalls, 0);
});

test('COD collection rejects non-COD and already-paid orders before writing', async () => {
  let writes = 0;
  let order = { payment_method: 'UPI', status: 'processing', payment_status: 'pending' };
  const controller = createPaymentController({
    get: async () => order,
    run: async () => { writes++; },
  });
  const response = responseRecorder();
  await controller.markCodCollected({ role: 'admin', body: { order_id: 12 } }, response);
  assert.equal(response.statusCode, 400);
  assert.match(response.body.message, /not a COD/);

  order = { payment_method: 'COD', status: 'delivered', payment_status: 'paid' };
  const paidResponse = responseRecorder();
  await controller.markCodCollected({ role: 'admin', body: { order_id: 12 } }, paidResponse);
  assert.equal(paidResponse.statusCode, 400);
  assert.match(paidResponse.body.message, /already been marked/);
  assert.equal(writes, 0);
});

test('COD collection and simulator routes require the admin guard', () => {
  const routes = readBackendFile('routes/paymentRoutes.js');
  assert.match(routes, /router\.post\('\/cod\/collect',\s*\.\.\.adminGuard,\s*paymentCtrl\.markCodCollected\)/);
  assert.match(routes, /router\.post\('\/simulate',\s*\.\.\.adminGuard,\s*paymentCtrl\.simulatePayment\)/);
});

test('COD collection transaction retains payment, audit, payout, and rollback steps', () => {
  const controller = readBackendFile('controllers/paymentController.js');
  const start = controller.indexOf('markCodCollected: async');
  const end = controller.indexOf('\n    },', start);
  const handler = controller.slice(start, end);
  for (const required of [
    'BEGIN TRANSACTION',
    'INSERT INTO payments',
    'INSERT INTO payment_events',
    "payment_status = 'paid'",
    'INSERT INTO order_events',
    'logFinancialEvent',
    'logTelemetryEvent',
    'supplier_payouts',
    "'cod_cash_collected'",
    'COMMIT',
    'ROLLBACK',
  ]) assert.ok(handler.includes(required), `COD collection should retain ${required}`);
});

test('refund disbursement and refund audit columns are defined in the Supabase baseline', () => {
  const schema = readBackendFile('migrations/supabase/01_init_supabase_schema.sql');
  assert.match(schema, /CREATE TABLE IF NOT EXISTS refund_disbursements/i);
  assert.match(schema, /pending_manual/);
  assert.match(schema, /admin_notes\s+TEXT/i);
  assert.match(schema, /idempotency_key\s+TEXT\s+UNIQUE/i);
});
