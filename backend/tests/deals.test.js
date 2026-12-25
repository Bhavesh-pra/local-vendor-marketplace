const test = require('node:test');
const assert = require('node:assert/strict');
const { clean, quote, catalog, published } = require('../services/deals');
const { manage, adminView, suggest } = require('../routes/deals');
const { validateCouponAndCalculateDiscount: validate } = require('../services/couponService');
const body = {
  code: 'COMBO',
  en: 'Rice and oil',
  mr: 'तांदूळ आणि तेल',
  hi: 'चावल और तेल',
  start: '2020-01-01 06:00',
  end: '2099-01-01 12:00',
  value: 10,
  cap: 15,
  min: 100,
  type: 'percentage',
  margin: 10,
  per: 1,
  limit: 2,
  items: [
    { id: 1, qty: 2, cost: 30 },
    { id: 2, qty: 1, cost: 50 },
  ],
};
const packs = [
  { id: 1, size: '1 kg', price: 50, quantity: 3, stock: 10, cost: 0 },
  { id: 2, size: '1 L', price: 100, quantity: 1, stock: 5, cost: 50 },
];
test('deal schedule, exact packs, margin and total caps', () => {
  const f = clean(body, packs);
  assert.equal(f.starts, '2020-01-01T00:30:00.000Z');
  assert.deepEqual(quote(f, packs), { discount: 15, profit: 75, net: 185 });
  assert.equal(quote(f, packs, true, Date.parse(f.ends)), null);
  assert.equal(quote(f, packs, true, Date.parse(f.starts) - 1), null);
  assert.equal(quote(f, packs.slice(0, 1)), null);
  for (const change of [{ quantity: 1 }, { size: '500g' }, { price: 1 }, { cost: 80 }, { stock: 0 }])
    assert.equal(quote(f, [{ ...packs[0], ...change }, packs[1]]), null);
  for (const change of [
    { value: -1 },
    { margin: 80 },
    { items: [] },
    { per: 3 },
    { cap: 0 },
    { start: '2026-02-30 12:00' },
    { type: 'unknown' },
    { items: [body.items[0], body.items[0]] },
    { items: [{ id: 1, cost: 0, qty: 1 }] },
  ])
    assert.throws(() => clean({ ...body, ...change }, packs));
  const bulk = clean({ ...body, type: 'fixed', items: [body.items[0]] }, packs);
  assert.deepEqual(quote(bulk, packs), { discount: 10, profit: 30, net: 90 });
});
test('promotion lifecycle, public redaction, suggestions, limits, stock notifications and reporting', async (t) => {
  const { PGlite } = require('@electric-sql/pglite');
  const pg = new PGlite();
  t.after(() => pg.close());
  const db = require('../pgAdapter').createPgAdapter({
    connect: async () => ({ query: pg.query.bind(pg), release() {} }),
  });
  await pg.exec(
    `
 CREATE ROLE anon;CREATE ROLE authenticated;CREATE TABLE users(user_id int primary key);INSERT INTO users VALUES(1),(2);
 CREATE TABLE coupons(coupon_id serial primary key,coupon_code text unique,coupon_type text,discount_value numeric,min_order_value numeric,max_discount_amount numeric,usage_limit integer,per_user_limit integer,status text,updated_at timestamptz);
 CREATE TABLE orders(order_id int primary key,total_amount numeric,status text,placed_at timestamptz,user_id int);
 CREATE TABLE order_items(order_id int,variant_id int,quantity int);
 CREATE TABLE coupon_redemptions(order_id int,coupon_id int,user_id int,discount_amount numeric);
 CREATE TABLE categories(category_id int,category_slug text);INSERT INTO categories VALUES(1,'kirana-a');
 CREATE TABLE products(product_id int,category_id int,product_name text,product_name_mr text,cost_price numeric,selling_price numeric,product_status text);
 INSERT INTO products VALUES(1,1,'Basmati Rice','तांदूळ',0,50,'active'),(2,1,'Oil','तेल',50,100,'active');
 CREATE TABLE product_variants(variant_id int primary key,product_id int,size text,price_override numeric,cost_override numeric,status text);
 INSERT INTO product_variants VALUES(1,1,'1 kg',null,null,'active'),(2,2,'1 L',null,null,'active');
 CREATE TABLE product_shipping(product_id int,free_shipping int);
 CREATE TABLE shop_lots(variant_id int,expiry date,quantity int);CREATE TABLE inventory(variant_id int,available_stock int,reorder_level int,last_restock_date date);INSERT INTO inventory VALUES(1,10),(2,0);
 CREATE TABLE coupon_categories(coupon_id int,category_id int);CREATE TABLE coupon_products(coupon_id int,product_id int);
 CREATE TABLE cart(cart_id int,user_id int,status text,created_at timestamptz);INSERT INTO cart VALUES(1,1,'active',now());
 CREATE TABLE cart_items(cart_id int,variant_id int,quantity int,unit_price numeric);INSERT INTO cart_items VALUES(1,1,3,50),(1,2,1,100);
 CREATE TABLE notifications(user_id int,type text,title text,message text,event_key text unique,metadata text);
 ` + require('fs').readFileSync(require.resolve('../migrations/14_promotions.sql'), 'utf8'),
  );
  await pg.exec(
    "ALTER TABLE users ADD COLUMN username text, ADD COLUMN role text DEFAULT 'customer', ADD COLUMN status text DEFAULT 'active', ADD COLUMN session_version integer DEFAULT 0; UPDATE users SET role='admin' WHERE user_id=2",
  );
  const express = require('express'),
    app = express();
  app.use(express.json());
  app.locals.database = db;
  require('../routes/deals').register(app, db);
  const previous = process.env.JWT_SECRET;
  process.env.JWT_SECRET = require('node:crypto').randomUUID();
  t.after(() => {
    if (previous === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previous;
  });
  const server = app.listen(0, '127.0.0.1');
  await require('node:events').once(server, 'listening');
  t.after(() => server.close());
  const call = async (path, userId, body, status = 200) => {
    const headers = { 'Content-Type': 'application/json' };
    if (userId)
      headers.Authorization =
        'Bearer ' + require('jsonwebtoken').sign({ userId }, process.env.JWT_SECRET);
    const response = await fetch('http://127.0.0.1:' + server.address().port + path, {
      method: body ? 'POST' : 'GET',
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    assert.equal(response.status, status, path);
    return response.json();
  };
  await call('/admin/deals', null, null, 401);
  await call('/admin/deals', 1, body, 403);
  await call('/admin/deals', 2, { ...body, margin: 95 }, 400);
  await call('/deals/watch', 1, { id: 2 });
  await call('/deals/watch', 1, { id: 1 }, 400);
  const p = await catalog(db, true);
  await call('/admin/deals', 2, body);
  assert.equal((await published(db, p)).length, 0);
  await call('/admin/deals', 2, { toggle: 'COMBO', active: true });
  assert.equal((await published(db, p)).length, 0);
  await pg.exec(
    'UPDATE inventory SET available_stock=6 WHERE variant_id=2;UPDATE inventory SET available_stock=7 WHERE variant_id=2;',
  );
  assert.equal((await db.all('SELECT * FROM notifications')).length, 1);
  assert.equal((await call('/deals/me', 1)).alerts.length, 1);
  assert.equal((await call('/deals/me', 2)).alerts.length, 0);
  await call('/deals/watch', 1, { id: 2, remove: true });
  assert.equal((await call('/deals/me', 1)).alerts.length, 0);
  const publicData = await call('/deals');
  assert.equal(publicData.offers[0].code, 'COMBO');
  assert(!JSON.stringify(publicData).includes('cost'));
  const offers = await suggest(db, 1, { subtotal: 250 });
  assert.equal(offers[0].saving, 15);
  assert(!JSON.stringify(offers).includes('cost'));
  const result = await validate(db, 1, 1, 'combo', 0);
  assert.equal(result.final_total, 235);
  assert.equal(result.profit, 75);
  assert.equal((await validate(db, 2, 1, 'combo')).valid, false);
  await pg.exec(
    "INSERT INTO orders VALUES(1,235,'completed',now(),1); INSERT INTO coupon_redemptions VALUES(1,1,1,15,75,185)",
  );
  assert.equal((await validate(db, 1, 1, 'combo')).valid, false);
  assert.equal((await suggest(db, 1, { subtotal: 250 }))[0].saving, 0);
  await pg.exec(
    "INSERT INTO orders VALUES(2,210,'completed',now(),2); INSERT INTO order_items VALUES (1,1,2),(1,2,1),(2,1,2),(2,2,1)",
  );
  assert.equal((await call('/deals')).pairs.length, 2);
  assert.equal((await call('/deals/me', 1)).picks.length, 2);
  assert.equal(Number((await adminView(db, p)).campaigns[0].profit), 75);
  await assert.rejects(manage(db, body, p));
  await manage(db, { toggle: 'COMBO', active: false }, p);
  assert.equal((await published(db, p)).length, 0);
});
