const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const { createPgAdapter } = require('../pgAdapter');
const { getPostgresTimeoutSettings } = require('../config');
const { postgresTlsOptions } = require('../securityConfig');
const { requireNonProductionPostgresTarget } = require('./nonProductionTarget');

const TABLES = Object.freeze({
  products: { pk: 'product_id', column: 'image_url' },
  product_images: { pk: 'image_id', column: 'image_url' },
  product_media: { pk: 'media_id', column: 'file_path' },
  review_images: { pk: 'image_id', column: 'image_url' },
});

const projectRefFromStorageUrl = value => {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' ? parsed.hostname.match(/^([a-z0-9-]+)\.supabase\.co$/i)?.[1]?.toLowerCase() || null : null;
  } catch { return null; }
};

const publicObjectUrl = (storageUrl, bucket, objectPath) => {
  const base = new URL(storageUrl);
  if (!projectRefFromStorageUrl(storageUrl)) throw new Error('A valid Supabase project URL is required.');
  return `${base.origin}/storage/v1/object/public/${bucket}/${objectPath.split('/').map(encodeURIComponent).join('/')}`;
};

const referenceKey = entry => `${entry.table}\0${entry.primary_key_name}\0${String(entry.primary_key_value)}`;

const validateReference = entry => {
  const definition = TABLES[entry.table];
  if (!definition || entry.primary_key_name !== definition.pk || entry.column !== definition.column ||
    !['string', 'number'].includes(typeof entry.primary_key_value) || String(entry.primary_key_value).length === 0 ||
    typeof entry.old_value !== 'string' || !entry.old_value.startsWith('/uploads/') ||
    typeof entry.new_value !== 'string' || !/^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/(products|reviews|videos)\/legacy\/[a-zA-Z0-9_./-]+$/.test(entry.new_value)) {
    throw new Error('Media reference manifest contains an invalid table, key, column, or URL.');
  }
  return definition;
};

const buildReferencePlan = ({ inventory, uploadManifest, storageUrl }) => {
  if (!inventory || inventory.summary?.missing_or_unsafe_references !== 0 || !Array.isArray(inventory.references)) {
    throw new Error('Media inventory is missing or contains unresolved references.');
  }
  if (!uploadManifest || uploadManifest.status !== 'upload_verified' || !Array.isArray(uploadManifest.objects)) {
    throw new Error('A fully verified Storage upload manifest is required before database reference updates.');
  }
  const projectRef = projectRefFromStorageUrl(storageUrl);
  if (!projectRef || uploadManifest.supabase_project_ref?.toLowerCase() !== projectRef) {
    throw new Error('Storage URL and verified upload manifest must reference the same Supabase project.');
  }

  const uploaded = new Map();
  for (const object of uploadManifest.objects) {
    if (!['uploaded_verified', 'already_present_verified'].includes(object.status) ||
      !['products', 'reviews', 'videos'].includes(object.bucket) || typeof object.object_path !== 'string' ||
      !/^legacy\/[a-zA-Z0-9_./-]+$/.test(object.object_path) || object.object_path.split('/').some(part => !part || part === '.' || part === '..') ||
      !/^[a-f0-9]{64}$/i.test(object.source_sha256 || '')) {
      throw new Error('Storage upload manifest contains an object that is not verified.');
    }
    const key = `${object.bucket}\0${object.object_path}`;
    if (uploaded.has(key)) throw new Error('Storage upload manifest contains duplicate objects.');
    uploaded.set(key, object);
  }

  const plan = [];
  const seen = new Set();
  for (const reference of inventory.references) {
    const definition = TABLES[reference.table];
    const identity = reference.primary_key;
    if (!definition || reference.column !== definition.column || !identity || Object.keys(identity).length !== 1 || identity[definition.pk] === undefined) {
      throw new Error('Media inventory contains an unsupported table or primary-key shape.');
    }
    if (typeof reference.current_value !== 'string' || !reference.current_value.startsWith('/uploads/') ||
      reference.current_value.slice('/uploads/'.length).split('/').join('/') !== reference.local_file) {
      throw new Error('Only intact relative /uploads references can be migrated automatically.');
    }
    const key = `${reference.suggested_storage_bucket}\0${reference.suggested_storage_path}`;
    const upload = uploaded.get(key);
    if (!upload || upload.source_sha256.toLowerCase() !== String(reference.file_sha256).toLowerCase()) {
      throw new Error(`Referenced object is missing from the verified upload manifest: ${reference.local_file}`);
    }
    const entry = {
      table: reference.table,
      primary_key_name: definition.pk,
      primary_key_value: identity[definition.pk],
      column: definition.column,
      old_value: reference.current_value,
      new_value: publicObjectUrl(storageUrl, reference.suggested_storage_bucket, reference.suggested_storage_path),
      bucket: reference.suggested_storage_bucket,
      object_path: reference.suggested_storage_path,
      sha256: upload.source_sha256.toLowerCase(),
    };
    validateReference(entry);
    const rowKey = referenceKey(entry);
    if (seen.has(rowKey)) throw new Error('Media inventory contains duplicate database references.');
    seen.add(rowKey);
    plan.push(entry);
  }
  if (!plan.length) throw new Error('Media inventory contains no local database references.');
  return { projectRef, entries: plan };
};

const selectCurrentReference = async (database, entry) => {
  const definition = validateReference(entry);
  return database.get(
    `SELECT "${definition.pk}" AS id, "${definition.column}" AS current_value FROM public."${entry.table}" WHERE "${definition.pk}" = ? FOR UPDATE`,
    [entry.primary_key_value],
  );
};

const applyReferencePlan = async (database, plan) => database.withContext(async () => {
  await database.run('BEGIN');
  const updates = [];
  const outcomes = [];
  for (const entry of plan.entries) {
    const row = await selectCurrentReference(database, entry);
    if (!row) throw new Error(`Media reference row is missing: ${entry.table}.${entry.primary_key_name}=${entry.primary_key_value}`);
    if (row.current_value === entry.new_value) {
      outcomes.push({ ...entry, status: 'already_updated' });
      continue;
    }
    if (row.current_value !== entry.old_value) {
      throw new Error(`Media reference changed since inventory: ${entry.table}.${entry.primary_key_name}=${entry.primary_key_value}`);
    }
    updates.push(entry);
  }
  for (const entry of updates) {
    const definition = validateReference(entry);
    const result = await database.run(
      `UPDATE public."${entry.table}" SET "${definition.column}" = ? WHERE "${definition.pk}" = ? AND "${definition.column}" = ?`,
      [entry.new_value, entry.primary_key_value, entry.old_value],
    );
    if (result.changes !== 1) throw new Error(`Media reference update lost a concurrent race: ${entry.table}.${definition.pk}=${entry.primary_key_value}`);
    outcomes.push({ ...entry, status: 'updated' });
  }
  await database.run('COMMIT');
  return outcomes;
});

const rollbackReferenceManifest = async (database, sourceManifest) => {
  if (!sourceManifest || !['prepared', 'applied', 'rolled_back'].includes(sourceManifest.status) || !Array.isArray(sourceManifest.entries) || !sourceManifest.entries.length) {
    throw new Error('A prepared or applied media-reference manifest is required for rollback.');
  }
  return database.withContext(async () => {
    await database.run('BEGIN');
    const reversals = [];
    for (const entry of sourceManifest.entries) {
      validateReference(entry);
      const row = await selectCurrentReference(database, entry);
      if (!row) throw new Error(`Media reference row is missing during rollback: ${entry.table}.${entry.primary_key_name}=${entry.primary_key_value}`);
      if (row.current_value === entry.old_value) {
        reversals.push({ ...entry, status: 'already_rolled_back' });
      } else if (row.current_value === entry.new_value) {
        reversals.push({ ...entry, status: 'rolled_back' });
      } else {
        throw new Error(`Media reference changed after migration; refusing rollback overwrite: ${entry.table}.${entry.primary_key_name}=${entry.primary_key_value}`);
      }
    }
    for (const entry of reversals.filter(item => item.status === 'rolled_back')) {
      const definition = validateReference(entry);
      const result = await database.run(
        `UPDATE public."${entry.table}" SET "${definition.column}" = ? WHERE "${definition.pk}" = ? AND "${definition.column}" = ?`,
        [entry.old_value, entry.primary_key_value, entry.new_value],
      );
      if (result.changes !== 1) throw new Error(`Media rollback lost a concurrent race: ${entry.table}.${definition.pk}=${entry.primary_key_value}`);
    }
    await database.run('COMMIT');
    return reversals;
  });
};

const argument = (args, key) => {
  const index = args.indexOf(key);
  return index < 0 ? null : args[index + 1] || null;
};
const writeNewManifest = (file, value) => {
  if (!file) throw new Error('Specify --manifest <new-file>; existing files are never overwritten.');
  const resolved = path.resolve(file);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx' });
  return resolved;
};

async function runCli(args = process.argv.slice(2)) {
  const rollback = args.includes('--rollback');
  const dryRun = args.includes('--dry-run') || !(args.includes('--confirm-update-media-references-to-non-production') || args.includes('--confirm-rollback-media-references-to-non-production'));
  const manifestPath = argument(args, '--manifest');
  const inputPath = rollback ? argument(args, '--rollback-manifest') : argument(args, '--upload-manifest');
  if (!inputPath) throw new Error(rollback ? 'Specify --rollback-manifest <applied-media-manifest>.' : 'Specify --upload-manifest <verified-upload-manifest>.');
  const sourceManifest = JSON.parse(fs.readFileSync(path.resolve(inputPath), 'utf8'));
  let plan;
  let storageUrl;
  if (rollback) {
    if (!['prepared', 'applied', 'rolled_back'].includes(sourceManifest.status)) throw new Error('Rollback requires a prepared or applied reference manifest.');
    plan = { projectRef: sourceManifest.project_ref, entries: sourceManifest.entries };
    storageUrl = process.env.SUPABASE_TEST_URL || `https://${plan.projectRef}.supabase.co`;
  } else {
    const inventoryPath = path.resolve(argument(args, '--inventory') || path.resolve(__dirname, '../../docs/media-inventory-local.json'));
    const inventory = JSON.parse(fs.readFileSync(inventoryPath, 'utf8'));
    storageUrl = process.env.SUPABASE_TEST_URL || `https://${sourceManifest.supabase_project_ref}.supabase.co`;
    plan = buildReferencePlan({ inventory, uploadManifest: sourceManifest, storageUrl });
  }

  const output = {
    created_at: new Date().toISOString(),
    mode: dryRun ? (rollback ? 'rollback-dry-run' : 'update-dry-run') : (rollback ? 'rollback' : 'apply'),
    project_ref: plan.projectRef,
    status: dryRun ? 'plan_ready' : 'prepared',
    entries: plan.entries.map(entry => ({ ...entry, status: 'planned' })),
  };
  let databaseUrl;
  if (!dryRun) {
    const requiredConfirmation = rollback ? '--confirm-rollback-media-references-to-non-production' : '--confirm-update-media-references-to-non-production';
    if (!args.includes(requiredConfirmation)) throw new Error(`Live reference changes require ${requiredConfirmation}.`);
    databaseUrl = requireNonProductionPostgresTarget({
      url: process.env.PG_MEDIA_DATABASE_URL,
      projectRef: process.env.PG_MEDIA_PROJECT_REF,
      approved: process.env.PG_MEDIA_APPROVED,
    });
    if (projectRefFromStorageUrl(storageUrl)?.toLowerCase() !== plan.projectRef.toLowerCase() || process.env.PG_MEDIA_PROJECT_REF.toLowerCase() !== plan.projectRef.toLowerCase()) {
      throw new Error('PostgreSQL target and verified media manifest must reference the same dedicated non-production project.');
    }
  }
  const outputPath = writeNewManifest(manifestPath, output);
  if (dryRun) {
    console.log(JSON.stringify({ status: output.status, references: output.entries.length, manifest: outputPath }));
    return output;
  }

  const pool = new Pool({ connectionString: databaseUrl, ssl: postgresTlsOptions(), ...getPostgresTimeoutSettings(), max: 1 });
  const database = createPgAdapter(pool);
  try {
    output.entries = rollback
      ? await rollbackReferenceManifest(database, sourceManifest)
      : await applyReferencePlan(database, plan);
    output.status = rollback ? 'rolled_back' : 'applied';
    fs.writeFileSync(outputPath, `${JSON.stringify(output, null, 2)}\n`);
    return output;
  } catch (error) {
    output.status = 'failed_or_unknown';
    output.failure = error.message;
    fs.writeFileSync(outputPath, `${JSON.stringify(output, null, 2)}\n`);
    throw error;
  } finally {
    await database.close();
  }
}

if (require.main === module) runCli().catch(error => { console.error(`Media reference operation failed: ${error.message}`); process.exitCode = 1; });

module.exports = { TABLES, buildReferencePlan, applyReferencePlan, rollbackReferenceManifest, publicObjectUrl, runCli };
