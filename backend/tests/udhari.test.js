const { test } = require('node:test');
const assert = require('node:assert/strict');
const { initDb } = require('../db');
const { createUdhariController } = require('../controllers/udhariController');

const invoke = async (handler, { params = {}, query = {}, body = {}, userId = 1 } = {}) => {
  const result = { statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(data) { this.body = data; return this; } };
  await handler({ params, query, body, userId }, result);
  return result;
};

test('offline Udhari ledger derives balance, rejects excess repayment and records auditable corrections', async (t) => {
  process.env.USE_POSTGRES = 'false'; process.env.DATABASE_PATH = ':memory:';
  const db = await initDb(); t.after(() => db.close());
  await db.run("INSERT INTO users(user_id,username,email,password_hash,role) VALUES(1,'Store Admin','admin@udhari.test','unused','admin')");
  const c = createUdhariController(db);
  const invalidPhone = await invoke(c.createCustomer, { body: { customer_name:'Test Walk-in',phone:'call me',village:'Kashele',due_cycle:'month_end' } });
  assert.equal(invalidPhone.statusCode, 400);
  const created = await invoke(c.createCustomer, { body: { customer_name:'Test Walk-in',phone:'+91 (987) 654-3210',village:'Kashele',due_cycle:'month_end' } });
  assert.equal(created.statusCode, 201);
  assert.equal(created.body.phone, '+919876543210');
  const id = created.body.store_customer_id;
  const debit = await invoke(c.addEntry, { params:{id}, body:{entry_type:'debit',amount:250,entry_date:'2026-11-01',due_date:'2026-11-30',note:'Monthly provisions',reference:'B-17'} });
  assert.equal(debit.statusCode,201);
  const credit = await invoke(c.addEntry, { params:{id}, body:{entry_type:'credit',amount:100,entry_date:'2026-11-10',note:'Part payment'} });
  assert.equal(credit.statusCode,201);
  const excess = await invoke(c.addEntry, { params:{id}, body:{entry_type:'credit',amount:151,entry_date:'2026-11-11',note:'Overpayment'} });
  assert.equal(excess.statusCode,409);
  const secondDebit = await invoke(c.addEntry, { params:{id}, body:{entry_type:'debit',amount:50,entry_date:'2026-11-11',due_date:'2026-11-30',note:'Duplicate bill'} });
  const correction = await invoke(c.correctEntry, { params:{entryId:secondDebit.body.entry_id}, body:{entry_date:'2026-11-12',reason:'Duplicate bill entry'} });
  assert.equal(correction.statusCode,201);
  const duplicateCorrection = await invoke(c.correctEntry, { params:{entryId:secondDebit.body.entry_id}, body:{entry_date:'2026-11-12',reason:'Try again'} });
  assert.equal(duplicateCorrection.statusCode,409);
  const detail = await invoke(c.getCustomer, { params:{id} });
  assert.equal(Number(detail.body.customer.balance),150);
  assert.equal(detail.body.audit.length,1);
  assert.equal(detail.body.audit[0].reason,'Duplicate bill entry');
});

test('Sprint 5 customer Udhari requests require owner approval and are scoped to the signed-in customer', async (t) => {
  process.env.USE_POSTGRES = 'false'; process.env.DATABASE_PATH = ':memory:';
  const db = await initDb(); t.after(() => db.close());
  await db.run("INSERT INTO users(user_id,username,email,password_hash,role) VALUES(1,'Store Admin','admin@sprint5.test','unused','admin')");
  await db.run("INSERT INTO users(user_id,username,email,password_hash,role) VALUES(2,'Pilot Customer','pilot@sprint5.test','unused','customer')");
  const controller=createUdhariController(db);
  const request=await invoke(controller.requestCredit,{userId:2,body:{customer_name:'Pilot Customer',phone:'9876543210',village:'Kashele',landmark:'Near temple'}});
  assert.equal(request.statusCode,201);
  const customerView=await invoke(controller.getMine,{userId:2});
  assert.equal(customerView.body.enabled,false);
  assert.equal(customerView.body.request.status,'pending');
  assert.equal((await invoke(controller.requestCredit,{userId:2,body:{customer_name:'Pilot Customer',phone:'9876543210',village:'Kashele'}})).statusCode,409);
  const ownerView=await invoke(controller.getRequests,{userId:1});
  assert.equal(ownerView.body.length,1);
  assert.equal(ownerView.body[0].landmark,'Near temple');
  const approved=await invoke(controller.reviewRequest,{userId:1,params:{id:request.body.request_id},body:{status:'approved'}});
  assert.equal(approved.statusCode,200);
  const active=await invoke(controller.getMine,{userId:2});
  assert.equal(active.body.enabled,true);
  assert.equal(active.body.customer.phone,'9876543210');
  assert.equal((await invoke(controller.reviewRequest,{userId:1,params:{id:request.body.request_id},body:{status:'rejected'}})).statusCode,404);

  const customerId=active.body.customer.store_customer_id || (await db.get('SELECT store_customer_id FROM store_customers WHERE user_id=2')).store_customer_id;
  await db.run(`INSERT INTO udhari_entries(store_customer_id,entry_type,amount,entry_date,due_date,note,created_by)
    VALUES(?,'debit',300,'2025-01-01','2099-12-31','Grocery order',1)`,[customerId]);
  await db.run(`INSERT INTO udhari_entries(store_customer_id,entry_type,amount,entry_date,note,created_by)
    VALUES(?,'credit',100,'2025-01-02','Part payment',1)`,[customerId]);
  const partial=await invoke(controller.getMine,{userId:2});
  const debit=partial.body.entries.find(entry=>entry.entry_type==='debit');
  assert.equal(debit.entry_status,'partial');
  assert.equal(Number(debit.remaining_amount),200);
  await db.run(`INSERT INTO udhari_entries(store_customer_id,entry_type,amount,entry_date,note,created_by)
    VALUES(?,'credit',200,'2025-01-03','Final payment',1)`,[customerId]);
  const paid=await invoke(controller.getMine,{userId:2});
  assert.equal(paid.body.entries.find(entry=>entry.entry_type==='debit').entry_status,'paid');
});
