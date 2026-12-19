const { test } = require('node:test');
const assert = require('node:assert/strict');
const { assertRequiredSchema, REQUIRED_RUNTIME_TABLES, REQUIRED_POSTGRES_COLUMNS } = require('../requiredSchema');
const db = { all: async sql => sql.includes('information_schema.tables') ? REQUIRED_RUNTIME_TABLES.map(name=>({name})) : Object.entries(REQUIRED_POSTGRES_COLUMNS).flatMap(([table_name,columns])=>columns.map(column_name=>({table_name,column_name}))), get: async () => ({ id: '012_pickup_schedule' }) };
test('required schema validation checks PostgreSQL tables and columns', async()=>assert.equal(await assertRequiredSchema(db),true));
test('required schema validation fails with a stable code when tables are missing', async()=>assert.rejects(assertRequiredSchema({all:async()=>[],get:async()=>null}),error=>error.code==='DATABASE_SCHEMA_MISSING_TABLES'&&/Required database tables are missing/.test(error.message)));
test('required schema validation names missing PostgreSQL columns with a stable code', async()=>assert.rejects(assertRequiredSchema({...db,all:async sql=>sql.includes('information_schema.tables')?REQUIRED_RUNTIME_TABLES.map(name=>({name})):Object.entries(REQUIRED_POSTGRES_COLUMNS).flatMap(([table_name,columns])=>columns.filter(c=>!(table_name==='orders'&&c==='total_amount')).map(column_name=>({table_name,column_name})))}),error=>error.code==='DATABASE_SCHEMA_MISSING_COLUMNS'&&/PostgreSQL columns are missing: orders.total_amount/.test(error.message)));
test('required schema validation fails with a stable code when the latest runtime migration is not recorded', async()=>assert.rejects(assertRequiredSchema({...db,get:async()=>null}),error=>error.code==='DATABASE_MIGRATION_REQUIRED'&&/Required database migration 012_pickup_schedule is not recorded/.test(error.message)));
test('required schema validation classifies a missing migration table without masking other database errors', async()=>{
 const relationMissing=Object.assign(new Error('relation does not exist'),{code:'42P01'});
 await assert.rejects(assertRequiredSchema({...db,get:async()=>{throw relationMissing;}}),error=>error.code==='DATABASE_MIGRATION_REQUIRED'&&/Run the reviewed migration command/.test(error.message));
});
test('required schema validation preserves unexpected migration lookup failures', async()=>{
 const connectionError=Object.assign(new Error('connection reset'),{code:'ECONNRESET'});
 await assert.rejects(assertRequiredSchema({...db,get:async()=>{throw connectionError;}}),error=>error===connectionError&&error.code==='ECONNRESET');
});
