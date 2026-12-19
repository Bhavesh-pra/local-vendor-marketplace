const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildReferencePlan, applyReferencePlan, rollbackReferenceManifest } = require('../scripts/migrate_media_references');

const storageUrl = 'https://test-ref.supabase.co';
const inventory = {
  summary: { missing_or_unsafe_references: 0 },
  references: [{
    table: 'products',
    primary_key: { product_id: 42 },
    column: 'image_url',
    current_value: '/uploads/products/item.png',
    local_file: 'products/item.png',
    file_sha256: 'a'.repeat(64),
    suggested_storage_bucket: 'products',
    suggested_storage_path: 'legacy/products/item.png',
  }],
};
const uploaded = {
  status: 'upload_verified',
  supabase_project_ref: 'test-ref',
  objects: [{ bucket: 'products', object_path: 'legacy/products/item.png', source_sha256: 'a'.repeat(64), status: 'uploaded_verified' }],
};

function createDb(initialValue) {
  const rows = new Map([[`products\0${42}`, { current_value: initialValue }]]);
  const calls = [];
  const database = {
    withContext: async callback => {
      const snapshot = new Map([...rows].map(([key, value]) => [key, { ...value }]));
      try { return await callback(); }
      catch (error) { rows.clear(); for (const [key, value] of snapshot) rows.set(key, value); calls.push('AUTO_ROLLBACK'); throw error; }
    },
    get: async (sql, params) => {
      calls.push(sql);
      const table = sql.match(/FROM public\."(\w+)"/)?.[1];
      return rows.get(`${table}\0${params[0]}`) || null;
    },
    run: async (sql, params = []) => {
      calls.push(sql);
      if (/^BEGIN/.test(sql) || /^COMMIT/.test(sql)) return { changes: 0 };
      if (/^UPDATE/.test(sql)) {
        const table = sql.match(/^UPDATE public\."(\w+)"/)?.[1];
        const row = rows.get(`${table}\0${params[1]}`);
        if (!row || row.current_value !== params[2]) return { changes: 0 };
        row.current_value = params[0];
        return { changes: 1 };
      }
      return { changes: 0 };
    },
  };
  return { database, rows, calls };
}

test('reference plan requires a complete verified upload manifest and maps every local URL', () => {
  const plan = buildReferencePlan({ inventory, uploadManifest: uploaded, storageUrl });
  assert.equal(plan.projectRef, 'test-ref');
  assert.equal(plan.entries.length, 1);
  assert.equal(plan.entries[0].new_value, 'https://test-ref.supabase.co/storage/v1/object/public/products/legacy/products/item.png');
  assert.throws(() => buildReferencePlan({ inventory, uploadManifest: { ...uploaded, status: 'failed_or_incomplete' }, storageUrl }), /fully verified/);
  assert.throws(() => buildReferencePlan({ inventory, uploadManifest: { ...uploaded, supabase_project_ref: 'other-ref' }, storageUrl }), /same Supabase project/);
});

test('reference update locks and verifies all rows before writing inside one transaction', async () => {
  const plan = buildReferencePlan({ inventory, uploadManifest: uploaded, storageUrl });
  const { database, rows, calls } = createDb('/uploads/products/item.png');
  const result = await applyReferencePlan(database, plan);
  assert.equal(result[0].status, 'updated');
  assert.equal(rows.get(`products\0${42}`).current_value, plan.entries[0].new_value);
  assert.ok(calls.some(call => /FOR UPDATE/.test(call)));
  assert.ok(calls.includes('COMMIT'));
});

test('reference updates reject stale source values before changing any row', async () => {
  const plan = buildReferencePlan({ inventory, uploadManifest: uploaded, storageUrl });
  const { database, rows, calls } = createDb('/uploads/products/changed.png');
  await assert.rejects(applyReferencePlan(database, plan), /changed since inventory/);
  assert.equal(rows.get(`products\0${42}`).current_value, '/uploads/products/changed.png');
  assert.ok(calls.includes('AUTO_ROLLBACK'));
  assert.ok(!calls.includes('COMMIT'));
});

test('reference rollback restores only unchanged migrated URLs and refuses to overwrite later edits', async () => {
  const plan = buildReferencePlan({ inventory, uploadManifest: uploaded, storageUrl });
  const applied = { status: 'applied', project_ref: plan.projectRef, entries: plan.entries };
  const success = createDb(plan.entries[0].new_value);
  const result = await rollbackReferenceManifest(success.database, applied);
  assert.equal(result[0].status, 'rolled_back');
  assert.equal(success.rows.get(`products\0${42}`).current_value, '/uploads/products/item.png');

  const changed = createDb('https://other.supabase.co/newer.png');
  await assert.rejects(rollbackReferenceManifest(changed.database, applied), /refusing rollback overwrite/);
  assert.equal(changed.rows.get(`products\0${42}`).current_value, 'https://other.supabase.co/newer.png');
  assert.ok(changed.calls.includes('AUTO_ROLLBACK'));
});
