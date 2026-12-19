const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');
const { createAdminController } = require('../controllers/adminController');
const { createAdminRoutes } = require('../routes/adminRoutes');
const { createPaymentController } = require('../controllers/paymentController');
const { createPayoutController } = require('../controllers/payoutController');
const { createPaymentRoutes } = require('../routes/paymentRoutes');
const { createPgAdapter } = require('../pgAdapter');
const { scopeController } = require('../services/controllerScope');
const { validateJwtSecret, postgresTlsOptions } = require('../securityConfig');
const { testConnection } = require('./testConnection');

process.env.JWT_SECRET = 'isolated-tests-only-'.repeat(4);
const token = (userId, role) => 'Bearer ' + jwt.sign({ userId, role }, process.env.JWT_SECRET);
const connectionString = process.env.PG_TEST_DATABASE_URL;
const projectRef = process.env.PG_TEST_PROJECT_REF;
const enabled = process.env.RUN_POSTGRES_INTEGRATION === 'true' && Boolean(connectionString && projectRef && process.env.PG_TEST_DATABASE_APPROVED === 'dedicated-non-production');

async function fixture(t) {
  const target = testConnection({
    url: connectionString,
    projectRef,
    approved: process.env.PG_TEST_DATABASE_APPROVED,
  });
  const pool = new Pool({ ...target, max: 1, connectionTimeoutMillis: 3000, statement_timeout: 5000, query_timeout: 6000 });
  t.after(() => pool.end());
  const db = createPgAdapter(pool);
  await db.exec(`
    CREATE TEMP TABLE suppliers(supplier_id INTEGER PRIMARY KEY,user_id INTEGER,supplier_name TEXT,supplier_status TEXT);
    CREATE TEMP TABLE products(product_id INTEGER PRIMARY KEY,supplier_id INTEGER,product_status TEXT,updated_at TIMESTAMPTZ);
    CREATE TEMP TABLE users(user_id INTEGER PRIMARY KEY,role TEXT,status TEXT,username TEXT,session_version INTEGER DEFAULT 0);
    CREATE TEMP TABLE wallet_transactions(id BIGSERIAL PRIMARY KEY,user_id INTEGER,type TEXT,amount NUMERIC,reference_id TEXT,idempotency_key TEXT UNIQUE);
    CREATE TEMP TABLE financial_events(entity_type TEXT,entity_id INTEGER,action TEXT,actor TEXT,metadata TEXT);
    CREATE TEMP TABLE analytics_events(event_name TEXT,user_id INTEGER,session_id TEXT,product_id INTEGER,category_id INTEGER,metadata TEXT);
    CREATE TEMP TABLE orders(order_id INTEGER PRIMARY KEY,user_id INTEGER,status TEXT,payment_status TEXT,payment_method TEXT,total_amount NUMERIC);
    CREATE TEMP TABLE payments(payment_id INTEGER PRIMARY KEY,order_id INTEGER,payment_method TEXT,idempotency_key TEXT,status TEXT,amount NUMERIC);
    CREATE TEMP TABLE refunds(refund_id INTEGER PRIMARY KEY,payment_id INTEGER,amount NUMERIC,reason TEXT,idempotency_key TEXT UNIQUE,status TEXT);
  `);
  await db.run('INSERT INTO suppliers VALUES (?, ?, ?, ?)', [900, 2, 'Supplier A', 'active']);
  await db.run('INSERT INTO suppliers VALUES (?, ?, ?, ?)', [901, 3, 'Supplier B', 'active']);
  await db.run('INSERT INTO products VALUES (?, ?, ?, ?)', [1, 900, 'active', null]);
  await db.run('INSERT INTO products VALUES (?, ?, ?, ?)', [2, 901, 'active', null]);
  for (const [userId, role, username] of [[1, 'admin', 'Admin'], [2, 'supplier', 'A'], [3, 'supplier', 'B'], [4, 'customer', 'C'], [5, 'customer', 'D']]) {
    await db.run('INSERT INTO users (user_id, role, status, username) VALUES (?, ?, ?, ?)', [userId, role, 'active', username]);
  }
  await db.run('INSERT INTO orders VALUES (?, ?, ?, ?, ?, ?)', [1, 4, 'pending', 'pending', 'COD', 100]);
  await db.run('INSERT INTO payments VALUES (?, ?, ?, ?, ?, ?)', [7, 1, 'UPI', 'known-payment', 'completed', 100]);
  await db.run('INSERT INTO refunds VALUES (?, ?, ?, ?, ?, ?)', [8, 7, 10, 'test', 'known-refund', 'requested']);
  const app = express(); app.locals.database = db; app.use(express.json());
  const payment = createPaymentController(db);
  app.use(createAdminRoutes(createAdminController(db)));
  app.use('/api/payments', createPaymentRoutes(db, payment, createPayoutController(db)));
  return { app, db, payment };
}

test('supplier product writes require ownership; admin and owner retain access', { skip: !enabled }, async t => {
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

test('customers cannot mint credit; audited admin adjustments preserve ledger access', { skip: !enabled }, async t => {
  const {app,db} = await fixture(t);
  assert.equal((await request(app).post('/api/payments/wallet/deposit').set('Authorization',token(4,'customer')).send({amount:10000})).status,403);
  assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM wallet_transactions')).n),0);
  const body={amount:100,user_id:4,reason:'Verified cash credit adjustment',idempotency_key:'adjust-1'};
  assert.equal((await request(app).post('/api/payments/wallet/deposit').set('Authorization',token(1,'admin')).send(body)).status,201);
  assert.equal((await request(app).post('/api/payments/wallet/deposit').set('Authorization',token(1,'admin')).send(body)).status,200);
  assert.equal((await request(app).post('/api/payments/wallet/deposit').set('Authorization',token(1,'admin')).send({...body,user_id:5})).status,409);
  assert.equal((await request(app).get('/api/payments/wallet/balance').set('Authorization',token(4,'customer'))).body.balance,100);
  assert.equal((await request(app).get('/api/payments/wallet/balance').set('Authorization',token(5,'customer'))).body.balance,0);
  for(const amount of ['100',-1,0,0.001]) assert.equal((await request(app).post('/api/payments/wallet/deposit').set('Authorization',token(1,'admin')).send({...body,amount})).status,400);
});

test('refund idempotency cannot reveal another customer record or change its payload', { skip: !enabled }, async t => {
  const {app} = await fixture(t);
  const body={payment_id:7,amount:10,reason:'test',idempotency_key:'known-refund'};
  const replay=await request(app).post('/api/payments/refund/request').set('Authorization',token(5,'customer')).send(body);
  assert.equal(replay.status,409);assert.equal(replay.body.refund_id,undefined);
  assert.equal((await request(app).post('/api/payments/refund/request').set('Authorization',token(4,'customer')).send(body)).status,200);
  assert.equal((await request(app).post('/api/payments/refund/request').set('Authorization',token(4,'customer')).send({...body,amount:20})).status,409);
});

test('unimplemented online payments and production simulator fail closed', async t => {
  const users = new Map([
    [1, { user_id: 1, username: 'Admin', role: 'admin', status: 'active', session_version: 0 }],
    [4, { user_id: 4, username: 'C', role: 'customer', status: 'active', session_version: 0 }],
  ]);
  const db = {
    isPostgres: true,
    withContext: callback => callback(),
    get: async (sql, params) => {
      if (/FROM\s+users\s+WHERE\s+user_id\s*=\s*\?/i.test(sql)) return users.get(Number(params[0])) || null;
      throw new Error('Unexpected database query in disabled-payment test.');
    },
    run: async () => { throw new Error('Unexpected database write in disabled-payment test.'); },
    all: async () => { throw new Error('Unexpected database query in disabled-payment test.'); },
  };
  const app = express(); app.locals.database = db; app.use(express.json());
  const payment = createPaymentController(db);
  app.use(createAdminRoutes(createAdminController(db)));
  app.use('/api/payments', createPaymentRoutes(db, payment, createPayoutController(db)));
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
