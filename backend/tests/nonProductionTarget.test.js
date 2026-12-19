const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  requireNonProductionPostgresTarget,
  requireNonProductionStorageTarget,
} = require('../scripts/nonProductionTarget');

const runtime = {
  runtimeDatabaseUrl: 'postgresql://app:secret@db.production-ref.supabase.co:5432/postgres',
  runtimeStorageUrl: 'https://production-ref.supabase.co',
};

test('non-production PostgreSQL target requires explicit approval and matching project reference', () => {
  const url = 'postgresql://postgres.test-ref:secret@aws-0-region.pooler.supabase.com:5432/postgres';
  assert.equal(requireNonProductionPostgresTarget({ url, projectRef: 'test-ref', approved: 'dedicated-non-production', ...runtime }), url);
  assert.throws(() => requireNonProductionPostgresTarget({ url, projectRef: 'test-ref', approved: '', ...runtime }), /explicit dedicated non-production/);
  assert.throws(() => requireNonProductionPostgresTarget({ url, projectRef: 'other-ref', approved: 'dedicated-non-production', ...runtime }), /does not match/);
});

test('non-production PostgreSQL target cannot alias the configured application project', () => {
  const url = 'postgresql://app:secret@db.production-ref.supabase.co:5432/postgres';
  assert.throws(() => requireNonProductionPostgresTarget({ url, projectRef: 'production-ref', approved: 'dedicated-non-production', ...runtime }), /different from the configured application/);
  assert.throws(() => requireNonProductionPostgresTarget({
    url: 'postgresql://postgres.production-ref:secret@aws-0-region.pooler.supabase.com:5432/postgres',
    projectRef: 'production-ref', approved: 'dedicated-non-production',
    runtimeDatabaseUrl: '', runtimeStorageUrl: runtime.runtimeStorageUrl,
  }), /different from the configured application/);
});

test('non-production Storage target requires a matching project and a separate runtime project', () => {
  const target = { url: 'https://test-ref.supabase.co', secretKey: 'test-only-secret', projectRef: 'test-ref', approved: 'dedicated-non-production', ...runtime };
  assert.deepEqual(requireNonProductionStorageTarget(target), {
    url: target.url, secretKey: target.secretKey, projectRef: target.projectRef,
  });
  assert.throws(() => requireNonProductionStorageTarget({ ...target, url: 'https://other-ref.supabase.co' }), /does not match/);
  assert.throws(() => requireNonProductionStorageTarget({ ...target, url: 'http://test-ref.supabase.co' }), /does not match/);
  assert.throws(() => requireNonProductionStorageTarget({ ...target, projectRef: 'bad/ref' }), /valid Supabase project reference/);
  assert.throws(() => requireNonProductionStorageTarget({ ...target, url: 'https://production-ref.supabase.co', projectRef: 'production-ref' }), /different from the configured application/);
});

test('loopback tests refuse remote hosts, URL overrides and missing approval', () => {
  const { testConnection } = require('./testConnection');
  const url = 'postgresql://postgres:00000000-0000-0000-0000-000000000000@127.0.0.1:55487/p5_test';
  const options = { projectRef: 'local-fixture', approved: 'dedicated-non-production', url };
  assert.equal(testConnection(options).ssl, false);
  assert.throws(() => testConnection({ ...options, approved: '' }));
  assert.throws(() => testConnection({ ...options, url: url + '?host=example.org' }));
  assert.throws(() => testConnection({ ...options, url: url.replace('127.0.0.1', 'example.org') }));
});
