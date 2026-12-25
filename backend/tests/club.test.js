const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const { createPgAdapter } = require('../pgAdapter');
const { ledger, rules, segments } = require('../services/club');
test('FIFO, reversals, expiration and audience boundaries', () => {
  const e = {
    user_id: 1,
    earn: 100,
    spend: 0,
    date: '2026-01-01',
    expiry: '2026-03-01',
    source: 'A',
    complete: true,
  };
  const use = { ...e, source: 'B', date: '2026-01-03', earn: 50, spend: 80, expiry: '2026-04-01' };
  assert.equal(ledger([e, use], 1, '2026-03-02').balance, 50);
  assert.equal(ledger([{ ...e, reversed: true }, use], 1, '2026-02-02').balance, 0);
  assert.equal(ledger([e, { ...use, reversed: true }], 1, '2026-02-02').balance, 100);
  assert.throws(() => rules({ enabled: true, rate: 101 }));
  assert.deepEqual(segments(5, 6000, '2020-01-01', 20, true), [
    'all',
    'regular',
    'high',
    'idle',
    'lost',
    'due',
  ]);
});
test('free packs cannot bypass cost or expiry', () => {
  const { clean, quote } = require('../services/deals');
  const item = { id: 1, qty: 2, cost: 10, size: '1 kg', price: 50, stock: 3, quantity: 2 };
  const input = {
    code: 'TWO',
    en: '2',
    mr: '२',
    hi: '२',
    start: '2020-01-01 06:00',
    end: '2099-01-01 08:00',
    cap: 50,
    min: 100,
    type: 'fixed',
    margin: 10,
    limit: 2,
    per: 1,
    items: [item],
    format: 'bogo',
    segment: 'first',
  };
  const offer = clean(input, [item]);
  assert.equal(quote(offer, [item]).discount, 50);
  assert.equal(quote(offer, [{ ...item, cost: 26 }]), null);
  assert.equal(quote(offer, [{ ...item, price: 60 }]), null);
  assert.throws(() => clean({ ...input, cap: 40 }, [item]));
  const gift = { ...item, id: 2, qty: 1, price: 15, quantity: 1 };
  assert.equal(
    quote(clean({ ...input, format: 'gift', items: [item, gift] }, [item, gift]), [item, gift]).discount,
    15,
  );
});
test('club accounts, wallet checkout, refunds, POS, reminders and admin controls', async (t) => {
  const pg = new PGlite();
  t.after(() => pg.close());
  const db = createPgAdapter({ connect: async () => ({ query: pg.query.bind(pg), release() {} }) });
  await pg.exec(
    `
 CREATE ROLE anon;CREATE ROLE authenticated;
 CREATE TABLE users(user_id int primary key,username text,role text,status text,session_version int,created_at timestamptz,phone_verified_at timestamptz,google_subject text,verified_phone_e164 text,verified_email text);
 INSERT INTO users VALUES(1,'owner','admin','active',0,'2020-01-01',null,'a'),(2,'customer','customer','active',0,'2021-01-01',null,'b');
 CREATE TABLE categories(category_id int,category_slug text);INSERT INTO categories VALUES(1,'kirana-rice');
 CREATE TABLE products(product_id int primary key,category_id int,product_name text,product_name_mr text,cost_price numeric,selling_price numeric,product_status text);
 INSERT INTO products VALUES(1,1,'Rice','तांदूळ',15,50,'active');
 CREATE TABLE product_variants(variant_id int primary key,product_id int,size text,price_override numeric,cost_override numeric,status text,barcode text);
 INSERT INTO product_variants VALUES(1,1,'1 kg',null,null,'active',null);
 CREATE TABLE inventory(variant_id int,available_stock int,reorder_level int,last_restock_date date,updated_at timestamptz);
 INSERT INTO inventory VALUES(1,30,1);
 CREATE TABLE inventory_movements(movement_id serial,variant_id int,actor_user_id int,movement_type text,quantity_change int,previous_quantity int,new_quantity int,notes text);
 ALTER TABLE products ADD updated_at timestamptz;ALTER TABLE product_variants ADD updated_at timestamptz;ALTER TABLE inventory ADD purchase_price numeric;
 CREATE TABLE suppliers(supplier_id int primary key);
 CREATE TABLE coupons(coupon_id serial primary key,coupon_code text,coupon_type text,discount_value numeric,min_order_value numeric,max_discount_amount numeric,usage_limit int,per_user_limit int,expiration_date text,status text,promotion jsonb);
 CREATE TABLE coupon_redemptions(coupon_id int,user_id int);
 CREATE TABLE coupon_products(coupon_id int,product_id int);
 CREATE TABLE coupon_categories(coupon_id int,category_id int);
 CREATE TABLE product_shipping(product_id int,free_shipping int);
 CREATE TABLE orders(order_id int primary key,user_id int,status text,placed_at timestamptz default now(),subtotal_amount numeric,coupon_id int,discount_amount numeric,total_amount numeric,payment_status text);
 CREATE TABLE order_items(order_item_id serial primary key,order_id int,variant_id int,quantity int);
 CREATE TABLE payments(payment_id int,order_id int);
 CREATE TABLE refunds(payment_id int,status text,amount numeric);
 CREATE TABLE returns(order_id int,status text);
 CREATE TABLE notifications(notification_id serial,user_id int,title text,message text,is_read int,read_at timestamptz,created_at timestamptz);
 CREATE TABLE store_customers(store_customer_id int,user_id int,customer_name text);
 CREATE TABLE udhari_entries(store_customer_id int,entry_type text,amount numeric);
 CREATE TABLE customer_shopping(user_id int,lists jsonb,favorites jsonb);
 INSERT INTO customer_shopping VALUES (2,'[{"name":"June","items":[{"id":1,"qty":2,"price":60}]}]','[]');
 CREATE TABLE cart(cart_id int,user_id int,status text,created_at timestamptz);
 INSERT INTO cart VALUES(1,2,'active',now()),(2,1,'active',now());
 CREATE TABLE cart_items(cart_id int,variant_id int,quantity int,unit_price numeric,updated_at timestamptz);
 INSERT INTO cart_items VALUES(1,1,4,50,now()-interval '2 days'),(2,1,4,50,now());
 ` +
      fs.readFileSync(require.resolve('../migrations/15_shop.sql'), 'utf8') +
      fs.readFileSync(require.resolve('../migrations/16_club.sql'), 'utf8'),
  );
  const express = require('express'),
    app = express();
  app.use(express.json());
  app.locals.database = db;
  require('../routes/club').register(app, db);
  require('../routes/shop').register(app, db);
  const secret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = randomUUID();
  t.after(() => {
    if (secret) process.env.JWT_SECRET = secret;
    else delete process.env.JWT_SECRET;
  });
  const server = app.listen(0, '127.0.0.1');
  await require('node:events').once(server, 'listening');
  t.after(() => server.close());
  const call = async (body, status = 200, userId = 2, path = '/club') => {
    const headers = { 'Content-Type': 'application/json' };
    if (userId)
      headers.Authorization = 'Bearer ' + require('jsonwebtoken').sign({ userId }, process.env.JWT_SECRET);
    const r = await fetch('http://127.0.0.1:' + server.address().port + path, {
      method: body ? 'POST' : 'GET',
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await r.text();
    assert.equal(r.status, status, (body?.kind || path) + ' ' + data.slice(0, 120));
    if (r.ok) return JSON.parse(data);
  };
  const oldCron = process.env.CRON_SECRET;
  process.env.CRON_SECRET = randomUUID();
  t.after(() => {
    if (oldCron) process.env.CRON_SECRET = oldCron;
    else delete process.env.CRON_SECRET;
  });
  await call(null, 401, 0);
  await call(null, 401, 0, '/cron/club');
  const admin = await call(null, 200, 1),
    me = await call();
  assert.equal(me.admin, undefined);
  assert.equal(me.lists[0].items[0].price, 50);
  const config = { ...admin.admin.config, enabled: true, rate: 10, referral: 5 };
  const update = { kind: 'rules', version: 1, config };
  await call(update, 400);
  await call(update, 200, 1);
  await call(update, 400, 1);
  await call({ kind: 'invite', code: me.wallet.invite }, 400);
  await call({ kind: 'invite', code: admin.wallet.invite });
  await call({ kind: 'invite', code: admin.wallet.invite }, 400);
  await call({ kind: 'plan', name: 'June', budget: 500, day: 1 });
  await call({ kind: 'preferences', key: 'offers', value: true });
  await call({ kind: 'preferences', key: 'personal', value: true });
  await call({ id: 1 }, 200, 2, '/club/view');
  const home = await call(null, 200, 2, '/club/home');
  assert.equal(home.recent[0].id, 1);
  assert.equal(home.recent[0].cost, undefined);
  const reminders = await call({ kind: 'preferences', key: 'reminders', value: true });
  assert.ok(reminders.unread >= 3);
  assert.equal((await call({ kind: 'read', key: 'all' })).unread, 0);
  const scheduled = await fetch('http://127.0.0.1:' + server.address().port + '/cron/club', {
    headers: { Authorization: 'Bearer ' + process.env.CRON_SECRET },
  });
  assert.equal(scheduled.status, 200);
  assert.equal((await scheduled.json()).checked, 2);
  assert.equal((await call()).unread, 0);
  await call({ kind: 'birthday', birthday: '02-31' }, 400);
  await call({ kind: 'birthday', birthday: '02-20' });
  await call({ kind: 'birthday', birthday: '02-21' }, 400);
  await pg.exec(
    "INSERT INTO orders(order_id,user_id,status,subtotal_amount,total_amount) VALUES(1,2,'placed',200,200);INSERT INTO order_items(order_id,variant_id,quantity) VALUES(1,1,4)",
  );
  assert.equal((await call()).wallet.balance, 0);
  await pg.exec("UPDATE orders SET status='completed'");
  assert.equal((await call()).wallet.balance, 20);
  assert.equal((await call(null, 200, 1)).wallet.balance, 5);
  await call({ kind: 'redeem', amount: 21 }, 400);
  const code = (await call({ kind: 'redeem', amount: 10 })).wallet.coupon;
  const validate = require('../services/couponService').validateCouponAndCalculateDiscount;
  assert.equal((await validate(db, 1, 2, code)).valid, false);
  assert.equal((await validate(db, 2, 1, code)).discount_amount, 10);
  await pg.exec(
    "INSERT INTO orders(order_id,user_id,status,subtotal_amount,total_amount,coupon_id,discount_amount) VALUES(2,2,'placed',200,190,1,10)",
  );
  assert.equal((await call()).wallet.balance, 10);
  assert.equal((await validate(db, 2, 1, code)).valid, false);
  await pg.exec("UPDATE orders SET status='cancelled' WHERE order_id=2");
  assert.equal((await call()).wallet.balance, 20);
  await pg.exec("INSERT INTO payments VALUES(1,1);INSERT INTO refunds VALUES(1,'completed',100)");
  assert.equal((await call()).wallet.balance, 10);
  await pg.exec("INSERT INTO refunds VALUES(1,'completed',100)");
  assert.equal((await call()).wallet.balance, 0);
  assert.equal((await call(null, 200, 1)).wallet.balance, 0);
  const op = {
    owner: 1,
    kind: 'sale',
    key: randomUUID(),
    method: 'cash',
    member: me.wallet.member,
    lines: [{ id: 1, name: 'Rice', size: '1 kg', qty: 4, price: 50 }],
  };
  await call(op, 200, 1, '/admin/shop');
  await call(op, 200, 1, '/admin/shop');
  assert.equal((await call()).wallet.balance, 20);
  assert.equal(
    (await call(null, 200, 1)).admin.customers.find((x) => x.id === 2).history[0].key.startsWith('POS-'),
    true,
  );
});
