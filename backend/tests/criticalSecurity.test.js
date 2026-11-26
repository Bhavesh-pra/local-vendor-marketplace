const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { open } = require('sqlite');
const sqlite3 = require('sqlite3');
const { createAdminController } = require('../controllers/adminController');
const { createAdminRoutes } = require('../routes/adminRoutes');
const { createPaymentController } = require('../controllers/paymentController');
const { createPayoutController } = require('../controllers/payoutController');
const { createPaymentRoutes } = require('../routes/paymentRoutes');
const { createPgAdapter } = require('../pgAdapter');
const { scopeController } = require('../services/controllerScope');
const { validateJwtSecret, postgresTlsOptions } = require('../securityConfig');

process.env.JWT_SECRET = 'isolated-tests-only-'.repeat(4);
const token = (userId, role) => 'Bearer ' + jwt.sign({ userId, role }, process.env.JWT_SECRET);

async function fixture(t) {
  const db = await open({ filename: ':memory:', driver: sqlite3.Database });
  t.after(() => db.close());
  await db.exec(`
    CREATE TABLE suppliers(supplier_id INTEGER PRIMARY KEY,user_id INTEGER,supplier_name TEXT,supplier_status TEXT);
    INSERT INTO suppliers VALUES(900,2,'Supplier A','active'),(901,3,'Supplier B','active');
    CREATE TABLE products(product_id INTEGER PRIMARY KEY,supplier_id INTEGER,product_status TEXT,updated_at TEXT);
    INSERT INTO products VALUES(1,900,'active',NULL),(2,901,'active',NULL);
    CREATE TABLE users(user_id INTEGER PRIMARY KEY,role TEXT,status TEXT,username TEXT,session_version INTEGER DEFAULT 0);
    INSERT INTO users(user_id,role,status,username) VALUES(1,'admin','active','Admin'),(2,'supplier','active','A'),(3,'supplier','active','B'),(4,'customer','active','C'),(5,'customer','active','D');
    CREATE TABLE wallet_transactions(id INTEGER PRIMARY KEY,user_id INTEGER,type TEXT,amount REAL,reference_id TEXT,idempotency_key TEXT UNIQUE);
    CREATE TABLE financial_events(entity_type TEXT,entity_id INTEGER,action TEXT,actor TEXT,metadata TEXT);
    CREATE TABLE analytics_events(event_name TEXT,user_id INTEGER,session_id TEXT,product_id INTEGER,category_id INTEGER,metadata TEXT);
    CREATE TABLE orders(order_id INTEGER PRIMARY KEY,user_id INTEGER,status TEXT,payment_status TEXT,payment_method TEXT,total_amount REAL);
    INSERT INTO orders VALUES(1,4,'pending','pending','COD',100);
    CREATE TABLE payments(payment_id INTEGER PRIMARY KEY,order_id INTEGER,payment_method TEXT,idempotency_key TEXT,status TEXT,amount REAL);
    INSERT INTO payments VALUES(7,1,'UPI','known-payment','completed',100);
    CREATE TABLE refunds(refund_id INTEGER PRIMARY KEY,payment_id INTEGER,amount REAL,reason TEXT,idempotency_key TEXT,status TEXT);
    INSERT INTO refunds VALUES(8,7,10,'test','known-refund','requested');
  `);
  const app = express(); app.locals.database = db; app.use(express.json());
  const payment = createPaymentController(db);
  app.use(createAdminRoutes(createAdminController(db)));
  app.use('/api/payments', createPaymentRoutes(db, payment, createPayoutController(db)));
  return { app, db, payment };
}

test('supplier product writes require ownership; admin and owner retain access', async t => {
  const {app, db} = await fixture(t);
  for (const [method, path, body] of [
    ['patch','/admin/products/2/status',{status:'archived'}],
    ['put','/admin/products/2',{product_name:'stolen'}],
    ['post','/admin/products/2/duplicate',{}],
  ]) assert.equal((await request(app)[method](path).set('Authorization',token(2,'supplier')).send(body)).status,403);
  assert.equal((await db.get('SELECT product_status FROM products WHERE product_id=2')).product_status,'active');
  assert.equal((await request(app).patch('/admin/products/1/status').set('Authorization',token(2,'supplier')).send({status:'inactive'})).status,200);
  assert.equal((await request(app).patch('/admin/products/2/status').set('Authorization',token(1,'admin')).send({status:'inactive'})).status,200);
  assert.equal((await request(app).get('/admin/dashboard').set('Authorization',token(2,'supplier'))).status,403);
  const suppliers = await request(app).get('/admin/suppliers').set('Authorization',token(2,'supplier'));
  assert.deepEqual(suppliers.body.map(x=>x.supplier_id),[900]);
});

test('customers cannot mint credit; audited admin adjustments preserve ledger access', async t => {
  const {app,db} = await fixture(t);
  assert.equal((await request(app).post('/api/payments/wallet/deposit').set('Authorization',token(4,'customer')).send({amount:10000})).status,403);
  assert.equal((await db.get('SELECT COUNT(*) AS n FROM wallet_transactions')).n,0);
  const body={amount:100,user_id:4,reason:'Verified cash credit adjustment',idempotency_key:'adjust-1'};
  assert.equal((await request(app).post('/api/payments/wallet/deposit').set('Authorization',token(1,'admin')).send(body)).status,201);
  assert.equal((await request(app).post('/api/payments/wallet/deposit').set('Authorization',token(1,'admin')).send(body)).status,200);
  assert.equal((await request(app).post('/api/payments/wallet/deposit').set('Authorization',token(1,'admin')).send({...body,user_id:5})).status,409);
  assert.equal((await request(app).get('/api/payments/wallet/balance').set('Authorization',token(4,'customer'))).body.balance,100);
  assert.equal((await request(app).get('/api/payments/wallet/balance').set('Authorization',token(5,'customer'))).body.balance,0);
  for(const amount of ['100',-1,0,0.001]) assert.equal((await request(app).post('/api/payments/wallet/deposit').set('Authorization',token(1,'admin')).send({...body,amount})).status,400);
});

test('refund idempotency cannot reveal another customer record or change its payload', async t => {
  const {app} = await fixture(t);
  const body={payment_id:7,amount:10,reason:'test',idempotency_key:'known-refund'};
  const replay=await request(app).post('/api/payments/refund/request').set('Authorization',token(5,'customer')).send(body);
  assert.equal(replay.status,409);assert.equal(replay.body.refund_id,undefined);
  assert.equal((await request(app).post('/api/payments/refund/request').set('Authorization',token(4,'customer')).send(body)).status,200);
  assert.equal((await request(app).post('/api/payments/refund/request').set('Authorization',token(4,'customer')).send({...body,amount:20})).status,409);
});

test('unimplemented online payments and production simulator fail closed', async t => {
  const {app} = await fixture(t);
  const oldEnv=process.env.NODE_ENV,oldFlag=process.env.ENABLE_PAYMENT_SIMULATOR;
  t.after(()=>{if(oldEnv===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=oldEnv;if(oldFlag===undefined)delete process.env.ENABLE_PAYMENT_SIMULATOR;else process.env.ENABLE_PAYMENT_SIMULATOR=oldFlag;});
  process.env.NODE_ENV='production';process.env.ENABLE_PAYMENT_SIMULATOR='true';
  assert.equal((await request(app).post('/api/payments/initiate').set('Authorization',token(4,'customer')).send({order_id:1,payment_method:'UPI'})).status,503);
  assert.equal((await request(app).post('/api/payments/simulate').set('Authorization',token(1,'admin')).send({payment_id:7,outcome:'success'})).status,503);
});

test('secrets reject known defaults and TLS verifies peers',()=>{
  for(const secret of ['', 'HELLO_WORLD_SECRET_DOCKER_KEY', 'your_jwt_secret_here', 'short']) assert.throws(()=>validateJwtSecret(secret));
  assert.equal(validateJwtSecret('a'.repeat(64)),'a'.repeat(64));
  assert.equal(postgresTlsOptions({}).rejectUnauthorized,true);
});

test('PostgreSQL concurrent controller transactions own distinct clients and return primary IDs',async()=>{
  let next=0;const calls=[];
  const pool={query:async()=>{throw new Error('Transactional query escaped to pool');},connect:async()=>{
    const id=++next;return {query:async(sql)=>{calls.push([id,sql]);await new Promise(r=>setTimeout(r,1));return {rows:sql.startsWith('INSERT')?[{payment_id:77,order_id:12}]:[],rowCount:1};},release:()=>calls.push([id,'RELEASE'])};
  }};
  const db=createPgAdapter(pool);
  const controller=scopeController(database=>({run:async()=>{
    await database.run('BEGIN TRANSACTION');
    const result=await database.run('INSERT INTO payments (order_id) VALUES (?)',[12]);
    assert.equal(result.lastID,77);
    await database.run('COMMIT');
  }}))(db);
  await Promise.all([controller.run(),controller.run()]);
  for(const id of [1,2]){
    const sql=calls.filter(x=>x[0]===id).map(x=>x[1]);
    assert.equal(sql[0],'BEGIN ISOLATION LEVEL SERIALIZABLE');assert.match(sql[1],/RETURNING "payment_id"/);assert.deepEqual(sql.slice(2),['COMMIT','RELEASE']);
  }
  await assert.rejects(()=>db.run('BEGIN'),/withContext/);
});

test('PostgreSQL exception rolls back and releases its client',async()=>{
  const calls=[];const db=createPgAdapter({connect:async()=>({query:async sql=>{calls.push(sql);return {rows:[]};},release:()=>calls.push('RELEASE')})});
  await assert.rejects(()=>db.withContext(async()=>{await db.run('BEGIN');throw new Error('failure');}),/failure/);
  assert.deepEqual(calls,['BEGIN ISOLATION LEVEL SERIALIZABLE','ROLLBACK','RELEASE']);
});
