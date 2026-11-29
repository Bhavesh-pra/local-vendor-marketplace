const { test } = require('node:test');
const assert = require('node:assert/strict');
const { initDb } = require('../db');
const { createUdhariController } = require('../controllers/udhariController');

const invoke = async (handler, { params = {}, query = {}, body = {}, userId = 1 } = {}) => {
  const result = { status: 200, body: null, status(code) { this.status = code; return this; }, json(data) { this.body = data; return this; } };
  await handler({ params, query, body, userId }, result);
  return result;
};

test('offline Udhari ledger derives balance, rejects excess repayment and records auditable corrections', async (t) => {
  process.env.USE_POSTGRES = 'false'; process.env.DATABASE_PATH = ':memory:';
  const db = await initDb(); t.after(() => db.close());
  await db.run("INSERT INTO users(user_id,username,email,password_hash,role) VALUES(1,'Store Admin','admin@udhari.test','unused','admin')");
  const c = createUdhariController(db);
  const created = await invoke(c.createCustomer, { body: { customer_name:'Test Walk-in',phone:'9876543210',village:'Kashele',due_cycle:'month_end' } });
  assert.equal(created.status, 201);
  const id = created.body.store_customer_id;
  const debit = await invoke(c.addEntry, { params:{id}, body:{entry_type:'debit',amount:250,entry_date:'2026-11-01',due_date:'2026-11-30',note:'Monthly provisions',reference:'B-17'} });
  assert.equal(debit.status,201);
  const credit = await invoke(c.addEntry, { params:{id}, body:{entry_type:'credit',amount:100,entry_date:'2026-11-10',note:'Part payment'} });
  assert.equal(credit.status,201);
  const excess = await invoke(c.addEntry, { params:{id}, body:{entry_type:'credit',amount:151,entry_date:'2026-11-11',note:'Overpayment'} });
  assert.equal(excess.status,409);
  const secondDebit = await invoke(c.addEntry, { params:{id}, body:{entry_type:'debit',amount:50,entry_date:'2026-11-11',due_date:'2026-11-30',note:'Duplicate bill'} });
  const correction = await invoke(c.correctEntry, { params:{entryId:secondDebit.body.entry_id}, body:{entry_date:'2026-11-12',reason:'Duplicate bill entry'} });
  assert.equal(correction.status,201);
  const duplicateCorrection = await invoke(c.correctEntry, { params:{entryId:secondDebit.body.entry_id}, body:{entry_date:'2026-11-12',reason:'Try again'} });
  assert.equal(duplicateCorrection.status,409);
  const detail = await invoke(c.getCustomer, { params:{id} });
  assert.equal(Number(detail.body.customer.balance),150);
  assert.equal(detail.body.audit.length,1);
  assert.equal(detail.body.audit[0].reason,'Duplicate bill entry');
});
