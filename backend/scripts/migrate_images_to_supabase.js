const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { createClient } = require('@supabase/supabase-js');
const { requireNonProductionStorageTarget } = require('./nonProductionTarget');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_INVENTORY = path.resolve(ROOT, '../docs/media-inventory-local.json');
const ALLOWED_BUCKETS = new Set(['products', 'reviews', 'videos']);

const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const contentTypeFor = file => ({
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
})[path.extname(file).toLowerCase()] || 'application/octet-stream';

const resolveInventoryPlan = (inventory, uploadsRoot = path.join(ROOT, 'uploads'), fileSystem = fs) => {
  if (!inventory || !Array.isArray(inventory.references) || inventory.summary?.missing_or_unsafe_references !== 0) {
    throw new Error('Inventory is missing or contains unresolved local references; refusing to prepare a Storage migration.');
  }
  const canonicalUploadsRoot = fileSystem.realpathSync(uploadsRoot);
  const objects = new Map();
  for (const reference of inventory.references) {
    const bucket = reference.suggested_storage_bucket;
    const objectPath = reference.suggested_storage_path;
    const localFile = reference.local_file;
    const expectedHash = reference.file_sha256;
    const storageParts = typeof objectPath === 'string' ? objectPath.split('/') : [];
    if (!ALLOWED_BUCKETS.has(bucket) || typeof objectPath !== 'string' || !/^legacy\/[a-zA-Z0-9_./-]+$/.test(objectPath) ||
      storageParts.some(part => !part || part === '.' || part === '..') ||
      typeof localFile !== 'string' || !/^[a-f0-9]{64}$/i.test(expectedHash || '')) {
      throw new Error('Inventory contains an invalid bucket, object path, local path, or hash.');
    }
    const normalizedParts = localFile.replace(/\\/g, '/').split('/');
    if (normalizedParts.some(part => !part || part === '.' || part === '..')) throw new Error('Inventory contains an unsafe local media path.');
    const absolute = path.resolve(uploadsRoot, ...normalizedParts);
    if (!absolute.startsWith(`${path.resolve(uploadsRoot)}${path.sep}`)) throw new Error('Inventory contains a local media path outside the uploads directory.');
    const fileInfo = fileSystem.lstatSync(absolute);
    if (!fileInfo.isFile() || fileInfo.isSymbolicLink()) throw new Error('Inventory media must be a regular file inside the uploads directory.');
    const canonicalFile = fileSystem.realpathSync(absolute);
    if (!canonicalFile.startsWith(`${canonicalUploadsRoot}${path.sep}`)) throw new Error('Inventory media resolves outside the uploads directory.');
    const key = `${bucket}\0${objectPath}`;
    const prior = objects.get(key);
    if (prior && (prior.absolute !== canonicalFile || prior.sha256 !== expectedHash.toLowerCase())) {
      throw new Error('Inventory maps conflicting local media to the same Storage object.');
    }
    objects.set(key, { bucket, objectPath, localFile, absolute: canonicalFile, sha256: expectedHash.toLowerCase() });
  }
  if (objects.size === 0) throw new Error('Inventory contains no referenced local media objects.');
  return [...objects.values()];
};

const toBuffer = async data => {
  if (Buffer.isBuffer(data)) return data;
  if (data instanceof Uint8Array) return Buffer.from(data);
  if (data && typeof data.arrayBuffer === 'function') return Buffer.from(await data.arrayBuffer());
  throw new Error('Storage returned an unsupported download payload.');
};

const migrateInventoryPlan = async ({ plan, storage, storageUrl, dryRun = false, readFile = fs.readFileSync, fetchImpl = globalThis.fetch, onResult }) => {
  const results = [];
  const record = result => {
    const index = results.findIndex(item => item.bucket === result.bucket && item.object_path === result.object_path);
    if (index < 0) results.push(result);
    else results[index] = result;
    onResult?.(result);
  };
  for (const object of plan) {
    const bytes = readFile(object.absolute);
    const localHash = sha256(bytes);
    if (localHash !== object.sha256) throw new Error(`Local file hash changed since inventory: ${object.localFile}`);
    if (dryRun) {
      record({ bucket: object.bucket, object_path: object.objectPath, source_sha256: localHash, status: 'planned' });
      continue;
    }

    const bucket = storage.from(object.bucket);
    const { error: uploadError } = await bucket.upload(object.objectPath, bytes, {
      contentType: contentTypeFor(object.localFile),
      upsert: false,
      cacheControl: '31536000',
    });
    if (!uploadError) {
      record({ bucket: object.bucket, object_path: object.objectPath, source_sha256: localHash, status: 'uploaded_unverified' });
    }
    const { data, error: downloadError } = await bucket.download(object.objectPath);
    if (downloadError || !data) throw new Error(`Unable to verify Storage object ${object.bucket}/${object.objectPath}.`);
    const storedHash = sha256(await toBuffer(data));
    if (storedHash !== localHash) throw new Error(`Storage hash mismatch for ${object.bucket}/${object.objectPath}.`);
    if (typeof fetchImpl !== 'function' || !storageUrl) throw new Error('Public Storage verification is not configured.');
    const publicUrl = bucket.getPublicUrl(object.objectPath)?.data?.publicUrl;
    let publicTarget;
    try { publicTarget = new URL(publicUrl); } catch { throw new Error(`Storage did not provide a valid public URL for ${object.bucket}/${object.objectPath}.`); }
    if (publicTarget.protocol !== 'https:' || publicTarget.origin !== new URL(storageUrl).origin || publicTarget.username || publicTarget.password) {
      throw new Error(`Storage returned an unsafe or unexpected public URL for ${object.bucket}/${object.objectPath}.`);
    }
    let publicResponse;
    try { publicResponse = await fetchImpl(publicTarget.href, { signal: AbortSignal.timeout(15000) }); }
    catch { throw new Error(`Public Storage object could not be fetched for ${object.bucket}/${object.objectPath}.`); }
    if (!publicResponse.ok) throw new Error(`Public Storage object is not readable for ${object.bucket}/${object.objectPath}.`);
    const publicHash = sha256(Buffer.from(await publicResponse.arrayBuffer()));
    if (publicHash !== localHash) throw new Error(`Public Storage hash mismatch for ${object.bucket}/${object.objectPath}.`);
    record({
      bucket: object.bucket,
      object_path: object.objectPath,
      source_sha256: localHash,
      status: uploadError ? 'already_present_verified' : 'uploaded_verified',
    });
  }
  return results;
};

const argValue = (args, name) => {
  const index = args.indexOf(name);
  return index < 0 ? null : args[index + 1] || null;
};

async function migrateImagesToSupabase({ dryRun, inventoryPath, manifestPath, confirmUpload, storage } = {}) {
  if (!manifestPath) throw new Error('Specify a new output path with --manifest <file>; existing files are never overwritten.');
  const resolvedInventoryPath = path.resolve(inventoryPath || DEFAULT_INVENTORY);
  const resolvedManifestPath = path.resolve(manifestPath);
  const uploadsRoot = path.resolve(ROOT, 'uploads');
  if (fs.existsSync(resolvedManifestPath)) throw new Error('Manifest output already exists; refusing to overwrite it.');
  if (resolvedManifestPath.startsWith(`${uploadsRoot}${path.sep}`)) throw new Error('Manifest output must be outside the persistent uploads directory.');
  if (!dryRun && !confirmUpload) throw new Error('Storage uploads require --confirm-upload-to-non-production.');

  let targetStorage = storage;
  let targetProjectRef = null;
  let targetStorageUrl = null;
  if (!dryRun && !targetStorage) {
    const target = requireNonProductionStorageTarget({
      url: process.env.SUPABASE_TEST_URL,
      secretKey: process.env.SUPABASE_TEST_SECRET_KEY,
      projectRef: process.env.SUPABASE_TEST_PROJECT_REF,
      approved: process.env.SUPABASE_STORAGE_APPROVED,
    });
    targetProjectRef = target.projectRef;
    targetStorageUrl = target.url;
    targetStorage = createClient(target.url, target.secretKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }).storage;
  } else if (!dryRun) {
    targetStorageUrl = process.env.SUPABASE_TEST_URL || null;
  }
  // Reject unsafe targets even on clean checkouts without the local inventory.
  if (!fs.existsSync(resolvedInventoryPath)) throw new Error('Media inventory file was not found.');
  const inventory = JSON.parse(fs.readFileSync(resolvedInventoryPath, 'utf8'));
  const plan = resolveInventoryPlan(inventory, uploadsRoot);
  const manifest = {
    generated_at: new Date().toISOString(),
    mode: dryRun ? 'dry-run' : 'dedicated-non-production-upload',
    inventory_file: path.relative(ROOT, resolvedInventoryPath).replace(/\\/g, '/'),
    supabase_project_ref: targetProjectRef,
    object_count: plan.length,
    status: 'in_progress',
    objects: [],
  };
  fs.mkdirSync(path.dirname(resolvedManifestPath), { recursive: true });
  fs.writeFileSync(resolvedManifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx' });

  try {
    await migrateInventoryPlan({
      plan,
      storage: targetStorage,
      storageUrl: targetStorageUrl,
      dryRun,
      onResult: result => {
        const index = manifest.objects.findIndex(item => item.bucket === result.bucket && item.object_path === result.object_path);
        if (index < 0) manifest.objects.push(result);
        else manifest.objects[index] = result;
        fs.writeFileSync(resolvedManifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
      },
    });
    manifest.status = dryRun ? 'plan_ready' : 'upload_verified';
  } catch (error) {
    manifest.status = 'failed_or_incomplete';
    manifest.failure = error.message;
    throw error;
  } finally {
    fs.writeFileSync(resolvedManifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  }
  return manifest;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const confirmUpload = args.includes('--confirm-upload-to-non-production');
  const dryRun = args.includes('--dry-run') || !confirmUpload;
  migrateImagesToSupabase({
    dryRun,
    confirmUpload,
    inventoryPath: argValue(args, '--inventory') || DEFAULT_INVENTORY,
    manifestPath: argValue(args, '--manifest'),
  }).then(result => {
    console.log(JSON.stringify({ status: result.status, object_count: result.object_count, manifest: path.resolve(argValue(args, '--manifest')) }));
  }).catch(error => {
    console.error(`Media migration failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { migrateImagesToSupabase, resolveInventoryPlan, migrateInventoryPlan, contentTypeFor, sha256 };
