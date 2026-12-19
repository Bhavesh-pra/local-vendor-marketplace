// Read-only local SQLite and uploads inventory. Does not access Supabase or write to either source.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { open } = require('sqlite');
const sqlite3 = require('sqlite3');

const root = path.resolve(__dirname, '..');
const databasePath = path.join(root, 'ecommerce.sqlite');
const uploadsRoot = path.join(root, 'uploads');
const mediaColumns = new Map([
  ['products', { column: 'image_url', bucket: 'products' }],
  ['product_images', { column: 'image_url', bucket: 'products' }],
  ['product_media', { column: 'file_path', bucketColumn: 'media_type' }],
  ['review_images', { column: 'image_url', bucket: 'reviews' }],
]);
const quoteIdentifier = value => `"${String(value).replace(/"/g, '""')}"`;

const parseOutput = () => {
  const index = process.argv.indexOf('--output');
  if (index < 0 || !process.argv[index + 1]) throw new Error('Use --output <new-json-file>; existing files are never overwritten.');
  return path.resolve(process.argv[index + 1]);
};

const walkFiles = directory => {
  const files = [];
  if (!fs.existsSync(directory)) return files;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walkFiles(absolutePath));
    else if (entry.isFile() && entry.name !== '.keep') {
      const bytes = fs.readFileSync(absolutePath);
      files.push({ path: path.relative(uploadsRoot, absolutePath).replace(/\\/g, '/'), size_bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') });
    }
  }
  return files;
};

const localUploadPath = value => {
  const source = String(value || '');
  const marker = source.indexOf('/uploads/');
  if (marker < 0) return null;
  let relative;
  try { relative = decodeURIComponent(source.slice(marker + '/uploads/'.length).split(/[?#]/)[0]); }
  catch { return { unsafe: true }; }
  relative = relative.replace(/\\/g, '/');
  if (!relative || relative.split('/').some(part => !part || part === '.' || part === '..')) return { unsafe: true };
  const absolute = path.resolve(uploadsRoot, ...relative.split('/'));
  if (!absolute.startsWith(`${uploadsRoot}${path.sep}`)) return { unsafe: true };
  return { relative, absolute };
};

const safeReferenceValue = value => {
  const source = String(value || '');
  try {
    const url = new URL(source);
    url.username = '';
    url.password = '';
    url.search = '';
    url.hash = '';
    return url.href;
  } catch { return source.split(/[?#]/)[0]; }
};

async function main() {
  const output = parseOutput();
  if (!fs.existsSync(databasePath)) throw new Error('Local SQLite source file was not found.');
  if (fs.existsSync(output)) throw new Error('Output already exists; refusing to overwrite it.');
  const files = walkFiles(uploadsRoot);
  const fileMap = new Map(files.map(file => [file.path, file]));
  const duplicateHashes = new Map();
  for (const file of files) duplicateHashes.set(file.sha256, [...(duplicateHashes.get(file.sha256) || []), file.path]);
  const database = await open({ filename: databasePath, driver: sqlite3.Database, mode: sqlite3.OPEN_READONLY });
  const references = [];
  const externalReferences = [];
  const missingReferences = [];
  const referencedPaths = new Set();
  try {
    for (const [table, config] of mediaColumns) {
      const columns = await database.all(`PRAGMA table_info(${quoteIdentifier(table)})`);
      if (!columns.length) continue;
      const primaryKeyColumns = columns.filter(column => column.pk).sort((a, b) => a.pk - b.pk);
      const selectColumns = [...new Set([...primaryKeyColumns.map(column => column.name), config.column, config.bucketColumn].filter(Boolean))];
      const rows = await database.all(`SELECT ${selectColumns.map(quoteIdentifier).join(', ')} FROM ${quoteIdentifier(table)} WHERE ${quoteIdentifier(config.column)} IS NOT NULL AND TRIM(${quoteIdentifier(config.column)}) <> ''`);
      for (const row of rows) {
        const value = String(row[config.column]);
        const identity = Object.fromEntries(primaryKeyColumns.map(column => [column.name, row[column.name]]));
        const locator = { table, primary_key: identity, column: config.column, current_value: safeReferenceValue(value) };
        const localPath = localUploadPath(value);
        if (!localPath) { externalReferences.push(locator); continue; }
        if (localPath.unsafe || !fs.existsSync(localPath.absolute)) { missingReferences.push(locator); continue; }
        const bucket = config.bucket || (/video/i.test(String(row[config.bucketColumn] || '')) ? 'videos' : 'products');
        const file = fileMap.get(localPath.relative);
        if (!file) { missingReferences.push(locator); continue; }
        referencedPaths.add(localPath.relative);
        references.push({ ...locator, local_file: localPath.relative, file_sha256: file.sha256, suggested_storage_bucket: bucket, suggested_storage_path: `legacy/${localPath.relative}` });
      }
    }
  } finally { await database.close(); }
  const duplicateGroups = [...duplicateHashes.values()].filter(group => group.length > 1);
  const report = {
    generated_at: new Date().toISOString(),
    source_database: 'backend/ecommerce.sqlite (opened read-only)',
    source_media_root: 'backend/uploads (read-only)',
    supabase_accessed: false,
    summary: {
      file_count: files.length,
      total_bytes: files.reduce((sum, file) => sum + file.size_bytes, 0),
      referenced_local_files: referencedPaths.size,
      orphaned_files: files.length - referencedPaths.size,
      missing_or_unsafe_references: missingReferences.length,
      external_references: externalReferences.length,
      duplicate_content_groups: duplicateGroups.length,
    },
    files,
    references,
    missing_references: missingReferences,
    external_references: externalReferences,
    duplicate_content_groups: duplicateGroups,
  };
  fs.writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' });
  process.stdout.write(JSON.stringify(report.summary));
}

main().catch(error => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
