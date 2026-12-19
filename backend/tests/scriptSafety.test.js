const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const scripts = [
  ...['backup.js', 'restore.js', 'schema_check.js', 'dbAudit.js'].map(file => [file, []]),
  ['migrate.js', []],
  ['apply_supabase_schema.js', []],
  ['apply_supabase_security.js', []],
  ['append_grocery_demo_products.js', ['--apply']],
  ['attach_grocery_images.js', ['--confirm-demo-catalog-update']],
  ['fix_grocery_svg_paths.js', ['--confirm-demo-catalog-update']],
  ['reset_demo_catalog.js', ['--confirm-reset', '--confirm-non-production-demo-reset']],
  ['migrate_images_to_supabase.js', ['--confirm-upload-to-non-production', '--manifest', path.join(os.tmpdir(), 'phase0-script-safety-unused.json')]],
  ['test_bucket.js', ['--confirm-create-test-bucket']],
  ['auditMigration.js', []],
  ['compareSqlitePostgres.js', ['--output', path.join(os.tmpdir(), 'phase0-script-safety-unused.json')]],
  ['verify_migration.js', []],
  ['phase2_admin_backup.js', []],
  ['migrate_to_supabase.js', ['--confirm-import-to-non-production']],
];

test('legacy schema, demo and Storage write tools cannot fall back to application credentials', () => {
  for (const [file, args] of scripts) {
    const env = {
      ...process.env,
      DATABASE_URL: 'postgresql://app:secret@db.production-ref.supabase.co:5432/postgres',
      SUPABASE_URL: 'https://production-ref.supabase.co',
      SUPABASE_SECRET_KEY: 'production-secret-placeholder',
      PG_MIGRATION_DATABASE_URL: 'postgresql://app:secret@db.production-ref.supabase.co:5432/postgres',
      PG_MIGRATION_PROJECT_REF: 'production-ref',
      PG_MIGRATION_APPROVED: 'dedicated-non-production',
      PG_DEMO_DATABASE_URL: 'postgresql://app:secret@db.production-ref.supabase.co:5432/postgres',
      PG_DEMO_PROJECT_REF: 'production-ref',
      PG_DEMO_APPROVED: 'dedicated-non-production',
      SUPABASE_TEST_URL: 'https://production-ref.supabase.co',
      SUPABASE_TEST_SECRET_KEY: 'production-secret-placeholder',
      SUPABASE_TEST_PROJECT_REF: 'production-ref',
      SUPABASE_STORAGE_APPROVED: 'dedicated-non-production',
      PG_PARITY_DATABASE_URL: 'postgresql://app:secret@db.production-ref.supabase.co:5432/postgres',
      PG_PARITY_PROJECT_REF: 'production-ref',
      PG_PARITY_APPROVED: 'dedicated-non-production',
      PG_IMPORT_TEST_URL: 'postgresql://app:secret@db.production-ref.supabase.co:5432/postgres',
      PG_IMPORT_PROJECT_REF: 'production-ref',
      PG_IMPORT_APPROVED: 'dedicated-non-production',
    };
    const result = spawnSync(process.execPath, [path.join(__dirname, '../scripts', file), ...args], {
      cwd: os.tmpdir(), env, encoding: 'utf8', timeout: 5_000,
    });
    assert.equal(result.status, 1, `${file} should refuse application credentials: ${result.stderr || result.stdout}`);
    assert.match(`${result.stderr}\n${result.stdout}`, /disabled|different from the configured application|explicit dedicated non-production/i, `${file} should explain its refusal`);
  }
});

test('legacy demo image writers refuse even a separately approved demo database', () => {
  const scripts = [
    ['append_grocery_demo_products.js', ['--apply']],
    ['attach_grocery_images.js', ['--confirm-demo-catalog-update']],
    ['fix_grocery_svg_paths.js', ['--confirm-demo-catalog-update']],
  ];
  for (const [file, args] of scripts) {
    const env = {
      ...process.env,
      DATABASE_URL: 'postgresql://app:secret@db.production-ref.supabase.co:5432/postgres',
      SUPABASE_URL: 'https://production-ref.supabase.co',
      PG_DEMO_DATABASE_URL: 'postgresql://demo:secret@db.demo-ref.supabase.co:5432/postgres',
      PG_DEMO_PROJECT_REF: 'demo-ref',
      PG_DEMO_APPROVED: 'dedicated-non-production',
    };
    const result = spawnSync(process.execPath, [path.join(__dirname, '../scripts', file), ...args], {
      cwd: os.tmpdir(), env, encoding: 'utf8', timeout: 5_000,
    });
    assert.equal(result.status, 1, `${file} must refuse to create local media references`);
    assert.match(`${result.stderr}\n${result.stdout}`, /disabled.*local \/uploads references/i);
  }
});

test('legacy seeders are disabled before SQLite, network or persistent media writes', () => {
  const scripts = [
    ['seedPhase4DiscoveryDataset.js', "throw new Error('Disabled:", ['require', "('sqlite')"].join('')],
    ['source_grocery_images.py', 'raise SystemExit("Disabled:', 'import urllib'],
    ['source_additional_grocery_images.py', 'raise SystemExit("Disabled:', 'import urllib'],
  ];
  for (const [file, refusal, setup] of scripts) {
    const source = fs.readFileSync(path.join(__dirname, '../scripts', file), 'utf8');
    const refusalIndex = source.indexOf(refusal);
    const setupIndex = source.indexOf(setup);
    assert.notEqual(refusalIndex, -1, `${file} must contain a clear disabled message`);
    assert.ok(setupIndex > refusalIndex, `${file} must refuse before database, network, or file setup`);
    if (file === 'seedPhase4DiscoveryDataset.js') assert.equal(refusalIndex, 0, 'the SQLite seeder must refuse at module entry');
  }
});
