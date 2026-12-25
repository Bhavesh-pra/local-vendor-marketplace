const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const { createPgAdapter } = require('../pgAdapter');
test('order, delivery, settlement and support integrity', async (t) => {
  const pg = new PGlite();
  t.after(() => pg.close());
  const db = createPgAdapter({ connect: async () => ({ query: async(...args)=>{try{return await pg.query(...args)}catch(e){console.log(e.message);throw e}}, release() {} }) });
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
 CREATE TABLE payments(payment_id int NOT NULL,order_id int);
 CREATE TABLE refunds(refund_id serial,payment_id int,status text,amount numeric);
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
      fs.readFileSync(require.resolve('../migrations/16_club.sql'), 'utf8')+
"\n ALTER TABLE users ADD phone text;\n INSERT INTO users(user_id,username,role,status,session_version) VALUES(3,'partner','customer','active',0),(4,'other','customer','active',0);\n ALTER TABLE products ADD supplier_id int,ADD image_url text;\n ALTER TABLE product_variants ADD sku text,ADD color text;\n INSERT INTO product_variants(variant_id,product_id,size,status,price_override) VALUES(2,1,'2 kg','active',90);\n INSERT INTO inventory(variant_id,available_stock,reorder_level) VALUES(2,15,1);\n ALTER TABLE inventory_movements ADD created_at timestamptz;\n ALTER TABLE notifications ADD type text,ADD metadata text,ADD event_key text unique;\n ALTER TABLE orders ADD updated_at timestamptz default now(),ADD order_number text DEFAULT 'ORDER', ADD delivery_area_id int DEFAULT 1, ADD delivery_pincode text DEFAULT '410201', ADD delivery_village text DEFAULT 'Village',ADD delivery_landmark text, ADD delivery_run_time text,ADD delivery_run_date text,ADD delivery_run_id int,ADD pickup_time text,ADD pickup_date text,ADD fulfillment_method text default 'delivery',ADD tax_amount numeric DEFAULT 0,ADD shipping_amount numeric DEFAULT 0,ADD customer_name text DEFAULT 'Buyer',ADD customer_phone text DEFAULT '999',ADD address_line_1 text DEFAULT 'private', ADD address_line_2 text,ADD delivered_at timestamptz,ADD payment_mode text DEFAULT 'standard',ADD payment_method text DEFAULT 'COD';\n ALTER TABLE order_items ADD product_snapshot jsonb, ADD unit_price numeric,ADD line_total numeric,ADD supplier_id int;\n CREATE TABLE supplier_payouts(order_id int);\n CREATE TABLE platform_settings(key text primary key,value text);\n CREATE TABLE delivery_run_slots(delivery_run_id int primary key,run_time text,is_active int,max_orders int);\n INSERT INTO delivery_run_slots VALUES(1,'23:59',1,10),(2,'23:58',1,10);\n CREATE TABLE delivery_areas(delivery_area_id serial primary key,village_name text,pincode text,road_distance_km numeric,is_active int default 1,fixed_fee numeric,free_above numeric);\n INSERT INTO delivery_areas(village_name,pincode,road_distance_km,fixed_fee,free_above) VALUES('Village','410201',2,10,100);\n CREATE TABLE delivery_discount_tiers(tier_id int,is_active int,minimum_basket_amount numeric,discount_amount numeric);\n CREATE TABLE order_events(id serial,order_id int,status text,message text,created_at timestamptz default now());\n ALTER TABLE payments ALTER COLUMN payment_id ADD GENERATED BY DEFAULT AS IDENTITY, ADD payment_method text,ADD status text,ADD amount numeric,ADD transaction_reference text,ADD idempotency_key text unique;\n ALTER TABLE refunds ADD reason text,ADD idempotency_key text unique,ADD admin_notes text;\n CREATE TABLE wallet_transactions(id serial,user_id int,type text,amount numeric,reference_id text,idempotency_key text unique);\n CREATE TABLE payment_events(event_id serial,payment_id int,previous_state text,new_state text,actor text,metadata text);\n CREATE TABLE reviews(review_id serial primary key,order_item_id int,user_id int,product_id int,comment text,rating int,status text,is_verified_purchase int);\n INSERT INTO orders(order_id,user_id,status,subtotal_amount,total_amount,payment_status) VALUES(1,2,'pending',100,100,'pending'),(2,2,'pending',100,100,'pending');\n INSERT INTO order_items(order_id,variant_id,quantity,unit_price,line_total) VALUES(1,1,2,50,100),(2,1,2,50,100);\n"+fs.readFileSync(require.resolve('../migrations/17_care.sql'), 'utf8'),
  );
  const express = require('express'),
    app = express();
  app.use(express.json());
  app.locals.database = db;
  require('../routes/care').register(app, db);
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
  const call = async (body, status = 200, userId = 2, path = '/care') => {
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
const day=require('../services/indiaDate').indiaDateOffset;
 const read=(u)=>call(null,200,u);
 const write=(u,kind,p={},status=200)=>call({token:randomUUID(),kind,...p},status,u);
 async function act(u,kind,p={},status=200,id=1){
 const data=await read(u),o=data.orders.concat(data.jobs).find(x=>x.id===id)|| (await read(1)).orders.find(x=>x.id===id);
 return write(u,kind,{id,version:o.version,...p},status)
 }
 await call(null,401,0);await call(null,403,2,'/care/report');
 assert.equal((await read(4)).orders.length,0);
 await write(2,'partner',{user:2,on:true},400);
 await write(1,'partner',{user:3,on:true});
 await write(1,'pause',{on:true});assert.equal((await read(2)).runs.length,0);
 await write(1,'pause',{on:false});await write(1,'holiday',{on:true,date:day(1)});
 assert(!(await read(2)).runs.some(x=>x.date===day(1)));
 await write(1,'holiday',{on:false,date:day(1)});
 await write(1,'capacity',{run:1,max:1});
 await write(1,'area',{area:1,name:'Village',pin:'410201',km:2,min:80,fee:10,free:100});
 await act(1,'confirmed');await act(1,'packed',{},400);
 await act(1,'propose',{line:1,variant:1,qty:1},400);
 await act(1,'propose',{line:1,variant:2,qty:1});
 await act(4,'accept',{},400);
 await act(2,'accept');
 assert.equal((await pg.query('SELECT available_stock FROM inventory WHERE variant_id=2')).rows[0].available_stock,14);
 assert.equal((await read(2)).orders.find(x=>x.id===1).items[0].variant,2);
 await act(1,'check',{line:1});await act(1,'packed');
 await act(1,'assign',{driver:3});await act(3,'collect');
 await assert.rejects(pg.exec("UPDATE orders SET status='completed' WHERE order_id=1"));
 await act(3,'fail',{note:'No answer'});
 await act(2,'reschedule',{run:1,date:day(1)});
 assert.equal((await read(2)).runs.find(x=>x.date===day(1)&&x.delivery_run_id===1).available,false);
 await act(3,'collect');
 await act(3,'issue',{},400);
 const pin=await act(2,'issue');
 await act(2,'issue',{},400);
 const privateState=await read(3);
 assert(!JSON.stringify(privateState).includes(pin.code));assert.equal(privateState.orders.length,0);assert.equal(privateState.jobs[0].phone,'999');
 await act(3,'deliver',{pin:'111',amount:100},400);await act(3,'deliver',{pin:pin.code,amount:1},400);
 await act(3,'deliver',{pin:pin.code,amount:100});
 await act(3,'deliver',{pin:pin.code,amount:100},400);
 assert(!JSON.stringify((await read(3)).jobs).includes('private'));
 assert.equal((await read(1)).summary.collected,100);
 await write(1,'settle',{day:day(),driver:3,expected:100,received:95},400);
 await write(1,'settle',{day:day(),driver:3,expected:100,received:95,note:'recheck'});
 await write(1,'expense',{day:day(),amount:7,note:'Fuel'});
 assert.equal((await read(1)).summary.difference,5);assert.ok((await call(null,200,1,'/care/report')).file.length>100);
 await act(2,'ticket',{issue:'quality',note:'damaged'});
 await act(1,'resolve',{ticket:1,result:'credit',amount:30,note:'Partial'});
 await act(1,'resolve',{ticket:1,result:'credit',amount:30,note:'Partial'},400);
 await act(2,'ticket',{issue:'payment',note:'check'});await act(1,'resolve',{ticket:2,result:'refund',amount:71,ref:'abc',note:'extra'},400);
 await act(2,'rate',{service:5,delivery:4,note:'Good'});await act(2,'product',{line:1,rating:4,note:'Nice'});
 await act(2,'product',{line:1,rating:4,note:'Nice'},400);await write(1,'respond',{key:'p1',note:'Thanks'});await write(1,'moderate',{key:'p1',hide:true});
 assert.equal((await read(1)).reviews.find(r=>r.key==='p1').hidden,true);
 for(const [u,k,p] of [[1,'confirmed',{}],[1,'check',{line:2}],[1,'packed',{}],[1,'assign',{driver:3}],[3,'collect',{}],[3,'upi',{ref:'UPI67890'}],[1,'verify',{ref:'UPI67890'}]])await act(u,k,p,200,2);
 const code=await act(2,'issue',{},200,2);
 await act(3,'deliver',{pin:code.code,amount:0},200,2);assert.equal((await read(1)).summary.upi,100);
 await write(1,'partner',{user:3,on:false});assert.equal((await read(3)).jobs.length,0);
 // Verify legacy markCodCollected cannot bypass active care_tasks proposal or driver assignment
 const { createPaymentController } = require('../controllers/paymentController');
 const paymentCtrl = createPaymentController(db);
 const makeRes = () => {
   const out = { code: 200, body: null };
   return { out, status(c){ out.code = c; return this; }, json(b){ out.body = b; return this; } };
 };
 await pg.exec("INSERT INTO orders(order_id,user_id,status,subtotal_amount,total_amount,payment_status,payment_method,payment_mode) VALUES(3,2,'confirmed',100,100,'pending','COD','standard'),(4,2,'out_for_delivery',100,100,'pending','COD','standard')");
 await pg.exec("INSERT INTO care_tasks(order_id,proposal,driver) VALUES(3,'{\"qty\":1}'::jsonb,NULL),(4,NULL,3)");
 const r3 = makeRes(); await paymentCtrl.markCodCollected({ role: 'admin', userId: 1, body: { order_id: 3 } }, r3);
 assert.equal(r3.out.code, 409);
 const r4 = makeRes(); await paymentCtrl.markCodCollected({ role: 'admin', userId: 1, body: { order_id: 4 } }, r4);
 assert.equal(r4.out.code, 409);
 // Verify reviewController.getReviews exposes owner_reply and hides moderated reviews
 await pg.exec("ALTER TABLE reviews ADD COLUMN IF NOT EXISTS title text, ADD COLUMN IF NOT EXISTS helpful_count int DEFAULT 0, ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now()");
 await pg.exec("CREATE TABLE IF NOT EXISTS review_images(review_id int, image_id serial, image_url text, created_at timestamptz DEFAULT now())");
 await pg.exec("INSERT INTO reviews(order_item_id,user_id,product_id,comment,rating,status,is_verified_purchase,owner_reply) VALUES(2,2,1,'Fresh pack',5,'approved',1,'Thank you!')");
 const { createReviewController } = require('../controllers/reviewController');
 const reviewCtrl = createReviewController(db);
 const rr = makeRes(); await reviewCtrl.getReviews({ params: { product_id: 1 }, query: { page: '1', limit: '10' } }, rr);
 assert.equal(rr.out.code, 200);
 assert.equal(rr.out.body.reviews.length, 1);
 assert.equal(rr.out.body.reviews[0].owner_reply, 'Thank you!');
});