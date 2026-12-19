const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { resolveInventoryPlan, migrateInventoryPlan, contentTypeFor } = require('../scripts/migrate_images_to_supabase');

const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

const fixture = t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'phase0-media-migration-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const bytes = Buffer.from('valid local media fixture');
  fs.mkdirSync(path.join(root, 'products'), { recursive: true });
  fs.writeFileSync(path.join(root, 'products', 'item.png'), bytes);
  const reference = {
    suggested_storage_bucket: 'products',
    suggested_storage_path: 'legacy/products/item.png',
    local_file: 'products/item.png',
    file_sha256: hash(bytes),
  };
  return { root, bytes, reference, inventory: { summary: { missing_or_unsafe_references: 0 }, references: [reference, { ...reference }] } };
};

test('media migration plan deduplicates references and refuses unsafe or unresolved inputs', t => {
  const { root, inventory, reference } = fixture(t);
  assert.equal(resolveInventoryPlan(inventory, root).length, 1);
  assert.throws(() => resolveInventoryPlan({ summary: { missing_or_unsafe_references: 1 }, references: [reference] }, root), /unresolved local references/);
  assert.throws(() => resolveInventoryPlan({ summary: { missing_or_unsafe_references: 0 }, references: [{ ...reference, local_file: '../ecommerce.sqlite' }] }, root), /unsafe local media path/);
  assert.throws(() => resolveInventoryPlan({ summary: { missing_or_unsafe_references: 0 }, references: [{ ...reference, suggested_storage_path: 'legacy/../item.png' }] }, root), /invalid bucket, object path/);
});

test('media migration refuses symlinks that lead outside the uploads root', t => {
  const { root, inventory, reference } = fixture(t);
  const outside = path.join(path.dirname(root), `${path.basename(root)}-outside.png`);
  const canonicalFs = { ...fs, realpathSync: value => path.resolve(value) === root ? root : outside };
  assert.throws(() => resolveInventoryPlan(inventory, root, canonicalFs), /resolves outside/);

  const symbolicFs = { ...fs, lstatSync: value => path.resolve(value) === path.join(root, 'products', 'item.png')
    ? { isFile: () => true, isSymbolicLink: () => true }
    : fs.lstatSync(value) };
  assert.throws(() => resolveInventoryPlan({ ...inventory, references: [reference] }, root, symbolicFs), /regular file/);
});

test('media dry run verifies local inventory hashes and performs no Storage operations', async t => {
  const { root, inventory } = fixture(t);
  const plan = resolveInventoryPlan(inventory, root);
  const result = await migrateInventoryPlan({ plan, dryRun: true });
  assert.equal(result[0].status, 'planned');
  assert.equal(result[0].source_sha256, inventory.references[0].file_sha256);
  await assert.rejects(migrateInventoryPlan({ plan: [{ ...plan[0], sha256: '0'.repeat(64) }], dryRun: true }), /hash changed/);
});

test('Storage migration uploads without overwrite and verifies the downloaded SHA-256', async t => {
  const { root, bytes, inventory } = fixture(t);
  const plan = resolveInventoryPlan(inventory, root);
  const objects = new Map();
  let options;
  const storage = { from: bucket => ({
    upload: async (objectPath, body, uploadOptions) => {
      options = uploadOptions;
      const key = `${bucket}/${objectPath}`;
      if (objects.has(key)) return { error: { code: 'ObjectAlreadyExists' } };
      objects.set(key, Buffer.from(body));
      return { error: null };
    },
    download: async objectPath => ({ data: objects.get(`${bucket}/${objectPath}`) || null, error: objects.has(`${bucket}/${objectPath}`) ? null : { code: 'NotFound' } }),
    getPublicUrl: objectPath => ({ data: { publicUrl: `https://test-ref.supabase.co/storage/v1/object/public/${bucket}/${objectPath}` } }),
  }) };

  const result = await migrateInventoryPlan({ plan, storage, storageUrl: 'https://test-ref.supabase.co', fetchImpl: async () => ({ ok: true, arrayBuffer: async () => Buffer.from(bytes) }) });
  assert.equal(result[0].status, 'uploaded_verified');
  assert.equal(options.upsert, false);
  assert.equal(options.contentType, 'image/png');
  assert.deepEqual(objects.get('products/legacy/products/item.png'), bytes);

  const retry = await migrateInventoryPlan({ plan, storage, storageUrl: 'https://test-ref.supabase.co', fetchImpl: async () => ({ ok: true, arrayBuffer: async () => Buffer.from(bytes) }) });
  assert.equal(retry[0].status, 'already_present_verified');
  assert.equal(contentTypeFor('clip.webm'), 'video/webm');
});

test('migration refuses remote hash mismatch and does not claim verification', async t => {
  const { root, inventory } = fixture(t);
  const plan = resolveInventoryPlan(inventory, root);
  const storage = { from: () => ({
    upload: async () => ({ error: null }),
    download: async () => ({ data: Buffer.from('different object'), error: null }),
    getPublicUrl: () => ({ data: { publicUrl: 'https://test-ref.supabase.co/storage/v1/object/public/products/legacy/products/item.png' } }),
  }) };
  await assert.rejects(migrateInventoryPlan({ plan, storage }), /Storage hash mismatch/);
});

test('migration does not claim verification when public Storage is inaccessible or altered', async t => {
  const { root, inventory } = fixture(t);
  const plan = resolveInventoryPlan(inventory, root);
  const bytes = fs.readFileSync(plan[0].absolute);
  const storage = { from: () => ({
    upload: async () => ({ error: null }),
    download: async () => ({ data: bytes, error: null }),
    getPublicUrl: () => ({ data: { publicUrl: 'https://test-ref.supabase.co/storage/v1/object/public/products/legacy/products/item.png' } }),
  }) };
  const options = { plan, storage, storageUrl: 'https://test-ref.supabase.co' };
  await assert.rejects(migrateInventoryPlan({ ...options, fetchImpl: async () => ({ ok: false, arrayBuffer: async () => Buffer.alloc(0) }) }), /not readable/);
  await assert.rejects(migrateInventoryPlan({ ...options, fetchImpl: async () => ({ ok: true, arrayBuffer: async () => Buffer.from('changed public content') }) }), /Public Storage hash mismatch/);
});
