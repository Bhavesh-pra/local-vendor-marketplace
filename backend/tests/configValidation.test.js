const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const os = require('node:os');
const { validateEnvironment, getPostgresTimeoutSettings, DEFAULT_POSTGRES_TIMEOUTS, matchesSupabaseProjectRef } = require('../config');
const common = { JWT_SECRET: 'runtime-config-test-secret-with-more-than-32-characters', FRONTEND_URL: 'http://localhost:5173', PORT: '3000', NODE_ENV: 'test', DATABASE_URL: 'postgresql://app:secret@db.project.supabase.co:5432/marketplace', SUPABASE_URL: 'https://project.supabase.co', SUPABASE_SECRET_KEY: 'test-only-secret' };
test('Supabase PostgreSQL URL is mandatory and SQLite settings are rejected', () => {
 assert.deepEqual(validateEnvironment(common), { database: 'supabase-postgresql' });
 assert.throws(() => validateEnvironment({...common, DATABASE_URL:''}), /DATABASE_URL is required/);
 for (const USE_POSTGRES of ['true', 'false', '0']) {
  assert.throws(() => validateEnvironment({...common, USE_POSTGRES}), /USE_POSTGRES is obsolete/);
 }
 assert.throws(() => validateEnvironment({...common, DATABASE_PATH:'ecommerce.sqlite'}), /DATABASE_PATH is obsolete/);
});
test('invalid database URL fails validation', () => {
 for(const DATABASE_URL of ['https://db.example.test','postgresql://','postgresql://user:pass@storage.project.supabase.co:5432/postgres']) assert.throws(()=>validateEnvironment({...common,DATABASE_URL}), /Supabase PostgreSQL URL/);
 assert.throws(()=>validateEnvironment({...common,DATABASE_URL:'postgresql://app:secret@localhost:5432/app'}), /Supabase database host/);
 assert.throws(()=>validateEnvironment({...common,SUPABASE_URL:'http://project.supabase.co'}),/SUPABASE_URL must be a valid absolute HTTPS URL/);
 assert.throws(()=>validateEnvironment({...common,SUPABASE_URL:'https://project.example.com'}),/must use the Supabase project URL host/);
 assert.throws(()=>validateEnvironment({...common,SUPABASE_URL:'https://different.supabase.co'}),/must belong to the same Supabase project/);
});
test('Supabase project reference guard supports direct and regional shared-pooler endpoints', () => {
 assert.equal(matchesSupabaseProjectRef('postgresql://postgres:secret@db.project-ref.supabase.co:5432/postgres','project-ref'), true);
 assert.equal(matchesSupabaseProjectRef('postgresql://postgres.project-ref:secret@aws-0-region.pooler.supabase.com:5432/postgres','project-ref'), true);
 assert.equal(matchesSupabaseProjectRef('postgresql://postgres.other-ref:secret@aws-0-region.pooler.supabase.com:5432/postgres','project-ref'), false);
 assert.deepEqual(validateEnvironment({...common,DATABASE_URL:'postgresql://postgres.project:secret@aws-0-region.pooler.supabase.com:5432/postgres'}), { database: 'supabase-postgresql' });
});
test('backend reports missing database URL before initialization', () => {
 const env={...process.env,...common,DATABASE_URL:''}; delete env.USE_POSTGRES; delete env.DATABASE_PATH;
 const result=spawnSync(process.execPath,[path.join(__dirname,'..','index.js')],{cwd:os.tmpdir(),encoding:'utf8',env});
 assert.equal(result.status,1); assert.match(result.stderr,/FATAL ERROR: DATABASE_URL is required/); assert.doesNotMatch(result.stdout,/Connecting to Supabase PostgreSQL/);
});
test('obsolete USE_POSTGRES fails startup before database initialization', () => {
 const env={...process.env,...common,USE_POSTGRES:'false'};
 const result=spawnSync(process.execPath,[path.join(__dirname,'..','index.js')],{cwd:os.tmpdir(),encoding:'utf8',env});
 assert.equal(result.status,1);
 assert.match(result.stderr,/FATAL ERROR: USE_POSTGRES is obsolete/);
 assert.doesNotMatch(result.stdout,/SUPABASE_POSTGRES_CONNECTED|Connecting to Supabase PostgreSQL/);
});
test('invalid general configuration fails early', () => {
 for(const PORT of ['0','65536','3000x']) assert.throws(()=>validateEnvironment({...common,PORT}),/PORT must be an integer/);
 assert.throws(()=>validateEnvironment({...common,FRONTEND_URL:'nope'}),/FRONTEND_URL must be/);
 for(const FRONTEND_URL of ['https://store.example.test/','https://store.example.test/path','https://store.example.test?x=1']) assert.throws(()=>validateEnvironment({...common,FRONTEND_URL}),/normalized origin/);
 assert.throws(()=>validateEnvironment({...common,NODE_ENV:'prod'}),/NODE_ENV must be/);
});
test('PostgreSQL timeout defaults and invalid values are validated', () => {
 assert.deepEqual(getPostgresTimeoutSettings({}),DEFAULT_POSTGRES_TIMEOUTS);
 assert.throws(()=>getPostgresTimeoutSettings({PG_POOL_MAX:'0'}),/PG_POOL_MAX/);
 assert.throws(()=>getPostgresTimeoutSettings({PG_STATEMENT_TIMEOUT_MS:'60000',PG_QUERY_TIMEOUT_MS:'60000'}),/must be greater/);
});


test('only Vercel API shared session URLs switch to transaction pooling', () => {
  const { apiDatabaseUrl } = require('../config');
  const session = 'postgresql://postgres.project:p%40ss@aws-0-region.pooler.supabase.com:5432/postgres?application_name=store';
  const tx = session.replace(':5432/', ':6543/');
  const vercel = DATABASE_URL => apiDatabaseUrl({ VERCEL:'1', DATABASE_URL });
  assert.equal(vercel(session),tx);
  assert.equal(vercel(session.replace(':5432/', '/')),tx);
  assert.equal(vercel(tx),tx);
  assert.equal(vercel(common.DATABASE_URL),common.DATABASE_URL);
  assert.equal(apiDatabaseUrl({DATABASE_URL:session}),session);
});
