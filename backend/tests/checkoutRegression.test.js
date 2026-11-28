const { test } = require('node:test');
const assert = require('node:assert/strict');
const { initDb } = require('../db');
const { createOrderController } = require('../controllers/orderController');
const { createAdminController } = require('../controllers/adminController');
const { createPaymentController } = require('../controllers/paymentController');
const { createOrderRoutes } = require('../routes/orderRoutes');
const { createAdminRoutes } = require('../routes/adminRoutes');
const { createPaymentRoutes } = require('../routes/paymentRoutes');
const { createPayoutController } = require('../controllers/payoutController');
const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');

test('fresh database, concurrent checkout, notes, COD settlement and current account authorization',async t=>{
  process.env.USE_POSTGRES='false';process.env.DATABASE_PATH=':memory:';
  process.env.JWT_SECRET='integration-only-secret-'.repeat(4);
  const db=await initDb();t.after(()=>db.close());
  assert.ok((await db.all('PRAGMA table_info(orders)')).some(x=>x.name==='notes'));
  const paymentColumns = new Set((await db.all('PRAGMA table_info(payments)')).map((column) => column.name));
  assert.ok(['provider', 'provider_order_id', 'provider_payment_id'].every((column) => paymentColumns.has(column)));
  assert.ok(await db.get("SELECT name FROM sqlite_master WHERE type='table' AND name='razorpay_webhook_events'"));
  await db.exec(`
    INSERT INTO users(user_id,username,email,password_hash,role) VALUES
    (1,'Admin','admin@test.invalid','unused','admin'),(2,'Supplier','supplier@test.invalid','unused','supplier'),
    (3,'Buyer','buyer@test.invalid','unused','customer'),(4,'Buyer2','buyer2@test.invalid','unused','customer');
    INSERT INTO suppliers(supplier_id,user_id,supplier_name) VALUES(90,2,'Supplier');
    INSERT INTO categories(category_id,category_name,category_slug) VALUES(1,'Test','test');
    INSERT INTO products(product_id,supplier_id,category_id,product_name,description,cost_price,selling_price) VALUES(1,90,1,'Fixture','Test product',50,100);
    INSERT INTO product_variants(variant_id,product_id,sku,is_default) VALUES(1,1,'TEST-SKU',1);
    INSERT INTO inventory(variant_id,supplier_id,available_stock,purchase_price) VALUES(1,90,1,50);
    INSERT INTO cart(cart_id,user_id) VALUES(1,3),(2,4);
    INSERT INTO cart_items(cart_id,variant_id,quantity,unit_price) VALUES(1,1,1,100),(2,1,1,100);
  `);
  const app=express();app.locals.database=db;app.use(express.json());
  app.use(createOrderRoutes(createOrderController(db,async()=>{})));
  app.use(createAdminRoutes(createAdminController(db)));
  app.use('/api/payments',createPaymentRoutes(db,createPaymentController(db),createPayoutController(db)));
  const token=(id,role)=>'Bearer '+jwt.sign({userId:id,role},process.env.JWT_SECRET);
  const orderBody=id=>({cart_id:id,name:'Buyer',email:'buyer@test.invalid',address:'123 Test Street',phone:'9876543210',paymentMethod:'COD',notes:'Call on arrival'});
  const responses=await Promise.all([3,4].map(id=>request(app).post('/orders').set('Authorization',token(id,'customer')).send(orderBody(id-2))));
  assert.equal(responses.filter(r=>r.status===201).length,1,JSON.stringify(responses.map(r=>[r.status,r.body])));
  const order=await db.get('SELECT * FROM orders');
  assert.equal(order.notes,'Call on arrival');assert.equal(order.payment_status,'pending');
  assert.equal((await db.get('SELECT available_stock FROM inventory')).available_stock,0);
  const duplicate=await request(app).post('/orders').set('Authorization',token(order.user_id,'customer')).send(orderBody(order.user_id-2));
  assert.notEqual(duplicate.status,201);
  assert.equal((await db.get('SELECT COUNT(*) AS n FROM orders')).n,1);
  const collected=await request(app).post('/api/payments/cod/collect').set('Authorization',token(1,'admin')).send({order_id:order.order_id});
  assert.equal(collected.status,200,JSON.stringify(collected.body));
  assert.equal((await db.get('SELECT payment_status FROM orders')).payment_status,'paid');
  assert.equal((await request(app).post('/api/payments/cod/collect').set('Authorization',token(1,'admin')).send({order_id:order.order_id})).status,400);
  const payout=await db.get('SELECT * FROM supplier_payouts');
  assert.equal(payout.supplier_id,90);assert.equal(payout.commission_deducted,10);assert.equal(payout.platform_fee_deducted,15);assert.equal(payout.amount,75);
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
  for (const [cartId, userId, paymentMethod] of [[3,3,'UPI'],[4,4,'CARD']]) {
    const onlineOrder = await request(app).post('/orders').set('Authorization',token(userId,'customer'))
      .send({ ...orderBody(cartId), paymentMethod }).expect(201);
    const stored = await db.get('SELECT payment_method, payment_status FROM orders WHERE order_id = ?', [onlineOrder.body.order_id]);
    assert.equal(stored.payment_method, paymentMethod);
    assert.equal(stored.payment_status, 'pending');
  }
});
