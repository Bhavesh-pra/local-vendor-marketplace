const { test } = require('node:test');
const assert = require('node:assert/strict');
const { REQUIRED_RUNTIME_TABLES } = require('../requiredSchema');
const { BUSINESS_TABLES, canonical, indexRowsByKey } = require('../scripts/compareSqlitePostgres');

test('read-only parity audit covers every required PostgreSQL runtime table', () => {
  assert.deepEqual(BUSINESS_TABLES, REQUIRED_RUNTIME_TABLES);
  for (const table of [
    'orders', 'order_items', 'order_events', 'inventory', 'inventory_movements',
    'store_customers', 'udhari_entries', 'udhari_audit_log', 'payments', 'payment_events',
    'refund_disbursements', 'supplier_payouts', 'coupon_redemptions', 'product_shipping',
    'product_warranty', 'saved_items', 'schema_versions',
  ]) assert.ok(BUSINESS_TABLES.includes(table), `parity audit must include ${table}`);
});

test('parity row indexing detects duplicate primary keys instead of silently collapsing them', () => {
  const result = indexRowsByKey([{ user_id: 4, role: 'admin' }, { user_id: 4, role: 'customer' }, { user_id: 5, role: 'customer' }], ['user_id']);
  assert.equal(result.duplicateKeys, 1);
  assert.equal(result.byKey.size, 2);
});

test('parity field comparison normalizes PostgreSQL/SQLite JSON, numeric, and boolean representations', () => {
  assert.equal(canonical('{"b":2,"a":1}', 'TEXT', 'jsonb'), canonical({ a: 1, b: 2 }, 'TEXT', 'jsonb'));
  assert.equal(canonical(12.5, 'NUMERIC', 'numeric'), canonical('12.5000', 'NUMERIC', 'numeric'));
  assert.equal(canonical(1, 'INTEGER', 'boolean'), canonical(true, 'INTEGER', 'boolean'));
  assert.equal(canonical('1', 'TEXT', 'integer'), canonical(1, 'INTEGER', 'integer'));
});
