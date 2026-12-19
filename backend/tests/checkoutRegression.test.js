const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Pool } = require('pg');
const { createPgAdapter } = require('../pgAdapter');
const { testConnection } = require('./testConnection');
const { createOrderController } = require('../controllers/orderController');
const { createAdminController } = require('../controllers/adminController');
const { createPaymentController } = require('../controllers/paymentController');
const { createOrderRoutes } = require('../routes/orderRoutes');
const { createAdminRoutes } = require('../routes/adminRoutes');
const { createPaymentRoutes } = require('../routes/paymentRoutes');
const { createCartController } = require('../controllers/cartController');
const { createCartRoutes } = require('../routes/cartRoutes');
const { createPayoutController } = require('../controllers/payoutController');
const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');

test('fresh database, concurrent checkout, notes, COD settlement and current account authorization',async t=>{
  const target = testConnection({
    url: process.env.PG_TEST_DATABASE_URL, projectRef: 'local-fixture',
    approved: process.env.PG_TEST_DATABASE_APPROVED,
  });
  // Clone only the disposable loopback fixture, retaining real constraints and indexes.
  const admin = new Pool({ ...target, connectionString: target.connectionString.replace('/p5_test', '/postgres') });
  const name = 'checkout_' + process.pid;
  await admin.query(`CREATE DATABASE ${name} TEMPLATE p5_test`);
  const db = createPgAdapter(new Pool({ ...target, connectionString: target.connectionString.replace('/p5_test', '/' + name) }));
  t.after(async () => {
    await db.close();
    try { await admin.query(`DROP DATABASE ${name}`); } finally { await admin.end(); }
  });
  process.env.JWT_SECRET='integration-only-secret-'.repeat(4);
  await require('../requiredSchema').assertRequiredSchema(db);
  const paymentColumns = new Set((await db.all("SELECT column_name FROM information_schema.columns WHERE table_name='payments'")).map(column => column.column_name));
  assert.ok(['provider', 'provider_order_id', 'provider_payment_id'].every((column) => paymentColumns.has(column)));
  assert.ok(await db.get("SELECT tablename FROM pg_tables WHERE tablename='razorpay_webhook_events'"));
  await db.exec(`
    INSERT INTO users(user_id,username,email,password_hash,role) VALUES
    (1,'Admin','admin@test.invalid','unused','admin'),(2,'Supplier','supplier@test.invalid','unused','supplier'),
    (3,'Buyer','buyer@test.invalid','unused','customer'),(4,'Buyer2','buyer2@test.invalid','unused','customer');
    INSERT INTO suppliers(supplier_id,user_id,supplier_name) VALUES(90,2,'Supplier');

    INSERT INTO products(product_id,supplier_id,category_id,product_name,description,cost_price,selling_price) VALUES(1,90,1,'Fixture','Test product',50,100);
    INSERT INTO product_variants(variant_id,product_id,sku,is_default) VALUES(1,1,'TEST-SKU',1);
    INSERT INTO inventory(variant_id,supplier_id,available_stock,purchase_price) VALUES(1,90,1,50);
    INSERT INTO cart(cart_id,user_id) VALUES(1,3),(2,4);
    INSERT INTO cart_items(cart_id,variant_id,quantity,unit_price) VALUES(1,1,1,100),(2,1,1,100);
  `);
  const fixtureCategory = await db.get("SELECT category_id FROM categories WHERE category_slug LIKE 'kirana-%' ORDER BY category_id LIMIT 1");
  await db.run('UPDATE products SET category_id = ? WHERE product_id = 1', [fixtureCategory.category_id]);
  const app=express();app.locals.database=db;app.use(express.json());
  app.use(createCartRoutes(createCartController(db)));
  app.use(createOrderRoutes(createOrderController(db,async()=>{})));
  app.use(createAdminRoutes(createAdminController(db)));
  app.use('/api/payments',createPaymentRoutes(db,createPaymentController(db),createPayoutController(db)));
  const token=(id,role)=>'Bearer '+jwt.sign({userId:id,role},process.env.JWT_SECRET);
  const [slot] = await require('../services/pickupService').options(db);
  const orderBody=id=>({cart_id:id,name:'Buyer',address:'123 Test Street',phone:'9876543210',paymentMethod:'COD',fulfillment_method:'pickup',notes:'Call on arrival',pickup_time:slot.pickup_time,pickup_date:slot.pickup_date});
  await db.run("UPDATE products SET sku='DEMO-GROCERY-1' WHERE product_id=1");
  const demoAdd = await request(app).post('/cart-items/').set('Authorization',token(3,'customer')).send({cart_id:1,product_id:1,quantity:1});
  assert.equal(demoAdd.status,409,JSON.stringify(demoAdd.body));
  await request(app).post('/cart-items/saved').set('Authorization',token(3,'customer')).send({product_id:1,variant_id:1}).expect(201);
  const savedDemo = await db.get('SELECT id FROM saved_items WHERE user_id=3 AND variant_id=1');
  const moveDemo = await request(app).post(`/cart-items/saved/${savedDemo.id}/move`).set('Authorization',token(3,'customer'));
  assert.equal(moveDemo.status,409,JSON.stringify(moveDemo.body));
  assert.equal((await db.get('SELECT COUNT(*)::int AS n FROM saved_items WHERE id=?',[savedDemo.id])).n,1,
    'unavailable demo products remain saved when moving to cart is rejected');
  const demoOrder = await request(app).post('/orders').set('Authorization',token(3,'customer')).send(orderBody(1));
  assert.equal(demoOrder.status,409,JSON.stringify(demoOrder.body));
  const item = await db.get('SELECT cart_item_id FROM cart_items WHERE cart_id=1 AND variant_id=1');
  await request(app).put('/cart-items/' + item.cart_item_id).set('Authorization',token(3,'customer')).send({quantity:2}).expect(409);
  assert.equal((await db.get('SELECT quantity FROM cart_items WHERE cart_item_id=?',[item.cart_item_id])).quantity,1);
  assert.equal((await db.get('SELECT COUNT(*)::int AS n FROM orders')).n,0);
  assert.equal((await db.get('SELECT status FROM cart WHERE cart_id=1')).status,'active');
  assert.equal((await db.get('SELECT available_stock FROM inventory WHERE variant_id=1')).available_stock,1);
  await db.run("UPDATE products SET sku='TEST-SKU' WHERE product_id=1");
  const responses=await Promise.all([3,4].map(id=>request(app).post('/orders').set('Authorization',token(id,'customer')).send(orderBody(id-2))));
  assert.equal(responses.filter(r=>r.status===201).length,1,JSON.stringify(responses.map(r=>[r.status,r.body])));
  const order=await db.get('SELECT * FROM orders');
  assert.equal(order.notes,'Call on arrival');assert.equal(order.payment_status,'pending');
  assert.equal(order.customer_email,'','checkout works without requiring an email address');
  assert.equal((await db.get('SELECT available_stock FROM inventory')).available_stock,0);
  const duplicate=await request(app).post('/orders').set('Authorization',token(order.user_id,'customer')).send(orderBody(order.user_id-2));
  assert.notEqual(duplicate.status,201);
  assert.equal((await db.get('SELECT COUNT(*)::int AS n FROM orders')).n,1);
  const invalidOptionalEmail = await request(app).post('/orders').set('Authorization',token(order.user_id,'customer'))
    .send({ ...orderBody(order.user_id - 2), email: 'not-an-email' });
  assert.equal(invalidOptionalEmail.status,400);
  assert.equal((await db.get('SELECT COUNT(*)::int AS n FROM orders')).n,1);
  const collected=await request(app).post('/api/payments/cod/collect').set('Authorization',token(1,'admin')).send({order_id:order.order_id});
  assert.equal(collected.status,200,JSON.stringify(collected.body));
  assert.equal((await db.get('SELECT payment_status FROM orders')).payment_status,'paid');
  assert.equal((await request(app).post('/api/payments/cod/collect').set('Authorization',token(1,'admin')).send({order_id:order.order_id})).status,400);
  const payout=await db.get('SELECT * FROM supplier_payouts');
  assert.equal(payout.supplier_id,90);assert.equal(Number(payout.commission_deducted),10);assert.equal(Number(payout.platform_fee_deducted),15);assert.equal(Number(payout.amount),75);
  const supplierView=await request(app).get('/api/payments/payouts').set('Authorization',token(2,'supplier'));
  assert.equal(supplierView.status,200);assert.equal(supplierView.body.payouts.length,1);
  const refundRequest=await request(app).post('/api/payments/refund/request').set('Authorization',token(order.user_id,'customer')).send({payment_id:collected.body.payment_id,amount:10,reason:'Test return',idempotency_key:'refund-once'});
  assert.equal(refundRequest.status,201,JSON.stringify(refundRequest.body));
  const refundId=refundRequest.body.refund_id;
  const approved=await request(app).post('/api/payments/refund/approve').set('Authorization',token(1,'admin')).send({refund_id:refundId,outcome:'approved'});
  assert.equal(approved.status,200);assert.equal(approved.body.status,'approved');
  assert.equal((await db.get('SELECT payment_status FROM orders')).payment_status,'paid');
  assert.equal((await db.get('SELECT status FROM refund_disbursements')).status,'pending_manual');
  const settled=await request(app).post('/api/payments/refund/approve').set('Authorization',token(1,'admin')).send({refund_id:refundId,outcome:'approved',settlement_reference:'cash-receipt-123'});
  assert.equal(settled.status,200,JSON.stringify(settled.body));assert.equal(settled.body.status,'completed');
  assert.equal((await db.get('SELECT status FROM refund_disbursements')).status,'completed');
  assert.equal((await db.get('SELECT payment_status FROM orders')).payment_status,'partially_refunded');
  assert.equal((await request(app).post('/api/payments/refund/approve').set('Authorization',token(1,'admin')).send({refund_id:refundId,outcome:'approved',settlement_reference:'cash-receipt-123'})).status,400);
  const adminToken=token(1,'admin');
  await db.run("UPDATE users SET role='customer' WHERE user_id=1");
  assert.equal((await request(app).get('/admin/dashboard').set('Authorization',adminToken)).status,403);
  await db.run("UPDATE users SET status='suspended' WHERE user_id=3");
  assert.equal((await request(app).get('/orders/my-orders').set('Authorization',token(3,'customer'))).status,401);
  await db.run('UPDATE users SET session_version=1 WHERE user_id=4');
  assert.equal((await request(app).get('/orders/my-orders').set('Authorization',token(4,'customer'))).status,401);

  await db.run("UPDATE users SET status='active' WHERE user_id=3");
  await db.run('UPDATE users SET session_version=0 WHERE user_id=4');
  await db.run("UPDATE cart SET status='abandoned' WHERE status='active'");
  await db.run('UPDATE inventory SET available_stock=2 WHERE variant_id=1');
  await db.exec(`
    INSERT INTO cart(cart_id,user_id,status) VALUES (3,3,'active'),(4,4,'active');
    INSERT INTO cart_items(cart_id,variant_id,quantity,unit_price) VALUES (3,1,1,100),(4,1,1,100);
  `);
  await db.run("INSERT INTO platform_settings(key,value) VALUES('checkout_settings',?)", [JSON.stringify({ codEnabled: true, onlinePaymentsEnabled: true })]);
  const previousGatewayEnv = {
    RAZORPAY_ENABLED: process.env.RAZORPAY_ENABLED,
    RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID,
    RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET,
    RAZORPAY_WEBHOOK_SECRET: process.env.RAZORPAY_WEBHOOK_SECRET,
  };
  Object.assign(process.env, {
    RAZORPAY_ENABLED: 'true',
    RAZORPAY_KEY_ID: 'test_key',
    RAZORPAY_KEY_SECRET: 'test_secret',
    RAZORPAY_WEBHOOK_SECRET: 'test_webhook_secret',
  });
  for (const [cartId, userId, paymentMethod] of [[3,3,'UPI'],[4,4,'CARD']]) {
    const onlineOrder = await request(app).post('/orders').set('Authorization',token(userId,'customer'))
      .send({ ...orderBody(cartId), paymentMethod }).expect(201);
    const stored = await db.get('SELECT payment_method, payment_status FROM orders WHERE order_id = ?', [onlineOrder.body.order_id]);
    assert.equal(stored.payment_method, paymentMethod);
    assert.equal(stored.payment_status, 'pending');
  }
  for (const [key, value] of Object.entries(previousGatewayEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }

  await db.run(`INSERT INTO store_customers(user_id,customer_name,phone,village,due_cycle,created_by,udhari_enabled)
    VALUES(3,'Buyer','9876543210','Kashele','month_end',1,1)`);
  await db.run('UPDATE inventory SET available_stock=1 WHERE variant_id=1');
  await db.exec(`INSERT INTO cart(cart_id,user_id,status) VALUES(5,3,'active');
    INSERT INTO cart_items(cart_id,variant_id,quantity,unit_price) VALUES(5,1,1,100);`);
  const creditOrder = await request(app).post('/orders').set('Authorization',token(3,'customer'))
    .send({ ...orderBody(5), paymentMethod: 'UDHARI' }).expect(201);
  const storedCreditOrder = await db.get('SELECT payment_mode,total_amount FROM orders WHERE order_id=?', [creditOrder.body.order_id]);
  assert.equal(storedCreditOrder.payment_mode, 'udhari');
  assert.equal(Number((await db.get('SELECT SUM(amount) AS due FROM udhari_entries WHERE entry_type=\'debit\'')).due), Number(storedCreditOrder.total_amount));
});
