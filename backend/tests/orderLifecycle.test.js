const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const jwt = require('jsonwebtoken');
const express = require('express');
const request = require('supertest');
const { Pool } = require('pg');
const { createPgAdapter } = require('../pgAdapter');
const { postgresTlsOptions } = require('../securityConfig');
const { allowedStatuses } = require('../services/orderLifecycle');

test('fulfilment follows the selected handoff and respects online payment', () => {
  const packed = { status: 'packed', fulfillment_method: 'pickup' };
  assert.deepEqual(allowedStatuses(packed), ['ready_for_pickup', 'cancelled']);
  assert.deepEqual(allowedStatuses({ ...packed, fulfillment_method: 'delivery' }), ['out_for_delivery', 'cancelled']);
  assert.deepEqual(allowedStatuses({ ...packed, payment_method: 'UPI', payment_status: 'pending' }), ['cancelled']);
  assert.deepEqual(allowedStatuses({ status: 'cancelled' }), []);
  assert.deepEqual(allowedStatuses({ status: 'returned' }), []);
});

test('checkout, admin fulfilment, COD and cancellation on isolated PostgreSQL tables', {
  skip: process.env.RUN_ORDER_TEST !== 'true',
}, async t => {
  const original = process.env.JWT_SECRET;
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: postgresTlsOptions() });
  const client = await pool.connect();
  t.after(() => {
    if (original === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = original;
    client.release(true);
    return pool.end();
  });
  const db = createPgAdapter({ connect: async () => ({ query: client.query.bind(client), release() {} }) });
  // Only temporary tables are visible to application SQL. Never consume public sequences.
  await db.exec('SET search_path TO pg_temp');
  const tables = ['cart','cart_items','orders','order_items','order_requests','order_events','inventory_movements',
    'notifications','alerts','payments','payment_events','supplier_payouts','financial_events','analytics_events',
    'expo_push_tokens','returns','return_policies','product_shipping','udhari_entries'];
  const defaults = await db.all(`SELECT table_name,column_name FROM information_schema.columns
    WHERE table_schema='public' AND column_default LIKE 'nextval%' AND table_name=ANY(?)`, [tables]);
  for (const table of tables) {
    await db.exec(`CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING ALL)`);
    for (const col of defaults.filter(row => row.table_name === table)) {
      await db.exec(`CREATE TEMP SEQUENCE ${table}_ids;
        ALTER TABLE ${table} ALTER COLUMN ${col.column_name} SET DEFAULT nextval('${table}_ids')`);
    }
  }
  await db.exec(`
    CREATE TEMP TABLE users AS SELECT id AS user_id, 'Test' AS username, 'active' AS status,
      0 AS session_version, CASE WHEN id=2 THEN 'admin' ELSE 'customer' END AS role FROM generate_series(1,3) id;
    ALTER TABLE users ALTER COLUMN user_id SET DEFAULT 99;
    ALTER TABLE users ADD email text, ADD password_hash text;
    CREATE TEMP TABLE store_customers AS SELECT 1 store_customer_id, 1 user_id, 1 udhari_enabled;
    CREATE TEMP TABLE products AS SELECT 1 product_id, 'Rice' product_name, 'तांदूळ' product_name_mr,
      'TEST-GROCERY-RICE' sku, 'active' product_status, 1 supplier_id, 120 selling_price, 120 mrp,
      NULL::text image_url, NULL::int return_policy_id;
    CREATE TEMP TABLE product_variants AS SELECT 1 variant_id, 1 product_id, 'RICE1' sku, '1 kg' size,
      NULL::text color, 'active' status, NULL::numeric price_override, NULL::numeric mrp_override;
    CREATE TEMP TABLE inventory AS SELECT 1 variant_id, 30 available_stock, 2 reorder_level, now() updated_at;
    CREATE TEMP TABLE platform_settings AS SELECT * FROM (VALUES ('delivery_base_fee','20'),('delivery_extra_km_rate','2')) s(key,value);
    CREATE TEMP TABLE delivery_areas AS SELECT 1 delivery_area_id, 'Test' village_name, '410201' pincode, 1 road_distance_km, 1 is_active, 25 fixed_fee, 300 free_above;
    CREATE TEMP TABLE pickup_slots AS SELECT '14:00' pickup_time, 10 capacity, true enabled UNION ALL SELECT '18:00',1,true;
    CREATE TEMP TABLE delivery_discount_tiers AS SELECT 1 tier_id, 0 minimum_basket_amount, 0 discount_amount, 1 is_active;
    CREATE TEMP TABLE delivery_run_slots AS SELECT 1 delivery_run_id, '18:00' run_time, 50 max_orders, 1 is_active;
  `);
  const app = express();
  app.locals.database = db;
  app.use(express.json());
  app.use(require('../routes/orderRoutes').createOrderRoutes(require('../controllers/orderController').createOrderController(db, async () => {}),db));
  app.use(require('../routes/adminRoutes').createAdminRoutes(require('../controllers/adminController').createAdminController(db)));
  app.post('/api/payments/cod/collect', require('../middleware/authenticate').authenticateHeader,
    require('../controllers/paymentController').createPaymentController(db).markCodCollected);
  const call = (method,url,userId=1) => request(app)[method](url)
    .set('Authorization', 'Bearer ' + jwt.sign({userId}, process.env.JWT_SECRET));
  const appointment = {pickup_date:require('../services/indiaDate').indiaDateOffset(1),pickup_time:'14:00'};
  async function checkout(method) {
    const {lastID} = await db.run("INSERT INTO cart(user_id,status) VALUES (1,'active')");
    await db.run('INSERT INTO cart_items(cart_id,variant_id,quantity,unit_price) VALUES (?,1,2,120)',[lastID]);
    const result = await call('post','/orders').send({ cart_id:lastID, paymentMethod:'COD', name:'Test',
      ...appointment, fulfillment_method:method, delivery_area_id:1, delivery_run_id:1, delivery_run_date:require('../services/indiaDate').indiaDateOffset(1), delivery_pincode:'410201', address:'Test lane' });
    assert.equal(result.status,201,JSON.stringify(result.body));
    return result.body.order_id;
  }
  const move = (id,status,user=2) => call('patch','/admin/orders/' + id + '/status',user).send({status});
  const collect = id => call('post','/api/payments/cod/collect',2).send({order_id:id});
  for (const method of ['pickup','delivery']) {
    const id = await checkout(method);
    const url = '/orders/' + id;
    await call('get',url,3).expect(403);
    const next = {...appointment,pickup_time:'18:00'};
    await call('patch',url+'/pickup',3).send(next).expect(404);
    if (method==='pickup') {
      await call('patch',url+'/pickup').send({...next,pickup_date:'2000-01-01'}).expect(409);
      await call('patch',url+'/pickup').send(next).expect(200);
      assert.equal((await call('get',url).expect(200)).body.pickup_history.length,2);
      assert.ok(!(await require('../services/pickupService').options(db)).some(s=>s.pickup_date===next.pickup_date&&s.pickup_time===next.pickup_time));
    } else {
      await call('patch',url+'/pickup').send(next).expect(409);
      assert.equal(Number((await call('get',url).expect(200)).body.shipping_amount),25);
    }
    await move(id,'confirmed',1).expect(403);
    await move(id,'completed').expect(409);
    await move(id,'confirmed').expect(200);
    await move(id,'packed').expect(200);
    const pickup = method === 'pickup';
    await move(id,pickup ? 'out_for_delivery' : 'ready_for_pickup').expect(409);
    const handoff = pickup ? 'ready_for_pickup' : 'out_for_delivery';
    await move(id,handoff).expect(200);
    await move(id,'completed').expect(200);
    await call('patch',url+'/pickup').send(appointment).expect(409);
    await move(id,'cancelled').expect(409);
    const before = (await call('get',url).expect(200)).body;
    assert.equal(before.payment_status,'pending');
    assert.ok(before.delivered_at);
    await collect(id).expect(200);
    await collect(id).expect(400);
    const after = (await call('get',url).expect(200)).body;
    assert.equal(after.payment_status,'paid');
    assert.equal(after.status,'completed');
    assert.equal(after.delivered_at,before.delivered_at);
    const events = (await call('get',url+'/events').expect(200)).body;
    assert.deepEqual(events.map(e => e.event_type || e.status),['placed','confirmed','packed',handoff,'completed','cash_collected']);
    assert.equal((await db.get('SELECT status FROM supplier_payouts WHERE order_id=?',[id])).status,'scheduled');
  }
  const cancelled = await checkout('pickup');
  await call('post','/orders/'+cancelled+'/cancel').expect(200);
  await call('post','/orders/'+cancelled+'/cancel').expect(400);
  await collect(cancelled).expect(400);
  const adminCancel = await checkout('delivery');
  await move(adminCancel,'confirmed').expect(200);
  await move(adminCancel,'cancelled').expect(200);
  await move(adminCancel,'cancelled').expect(409);
  assert.equal((await db.get('SELECT available_stock FROM inventory')).available_stock,26);
  const approval = await checkout('pickup');
  await call('post','/orders/'+approval+'/requests').send({request_type:'cancel',reason:'Test'}).expect(201);
  const {request_id} = await db.get('SELECT request_id FROM order_requests WHERE order_id=?',[approval]);
  await call('patch','/admin/requests/'+request_id,2).send({status:'approved'}).expect(200);
  await call('patch','/admin/requests/'+request_id,2).send({status:'approved'}).expect(400);
  assert.equal((await db.get('SELECT available_stock FROM inventory')).available_stock,26);
  const credit = await checkout('pickup');
  await db.run("UPDATE orders SET payment_mode='udhari' WHERE order_id=?", [credit]);
  await db.run(`INSERT INTO udhari_entries(store_customer_id,entry_type,amount,entry_date,reference,created_by,note)
    SELECT 1,'debit',total_amount,CURRENT_DATE,order_number,1,'Test checkout' FROM orders WHERE order_id=?`,[credit]);
  await collect(credit).expect(400);
  await call('post','/orders/'+credit+'/cancel').expect(200);
  assert.equal(Number((await db.get("SELECT amount FROM udhari_entries WHERE entry_type='credit'")).amount),240);
  const guest = { ...appointment, key:randomBytes(16).toString('hex'), phone:'9000000000', name:'Guest',
    paymentMethod:'COD', fulfillment_method:'pickup', items:[{variant_id:1,quantity:2,price:120}] };
  const receipt = await request(app).post('/guest/pickup').send(guest).expect(201);
  const repeated = await request(app).post('/guest/pickup').send(guest).expect(200);
  assert.equal(receipt.body.order_number,repeated.body.order_number);
  assert.equal((await db.get('SELECT available_stock FROM inventory')).available_stock,24);
  await db.run("UPDATE products SET product_name='Renamed'");
  const list = (await call('get','/orders/my-orders').expect(200)).body;
  assert.equal(list.length,6);
  assert.ok(list.every(row => row.first_product_name === 'Rice'));
  assert.equal((await call('get','/admin/orders/'+cancelled,2).expect(200)).body.items[0].product_name,'Rice');
});
