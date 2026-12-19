const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
test('Compose requires Supabase URL, has no local database volume, and waits for readiness', () => {
 const compose=fs.readFileSync(path.join(__dirname,'..','..','docker-compose.yml'),'utf8');
 assert.match(compose,/DATABASE_URL=\$\{DATABASE_URL:\?Set DATABASE_URL/);
 assert.match(compose,/SUPABASE_SECRET_KEY=\$\{SUPABASE_SECRET_KEY:\?Set the backend-only Supabase secret key/);
 assert.match(compose,/FRONTEND_URL=\$\{FRONTEND_URL:\?Set FRONTEND_URL to the public frontend origin/);
 assert.doesNotMatch(compose,/FRONTEND_URL=http:\/\/localhost:8080/);
 assert.doesNotMatch(compose,/USE_POSTGRES|DATABASE_PATH|backend_data|backend_backups|backend_uploads|postgres:/);
 assert.match(compose,/condition:\s*service_healthy/);
});
test('SQLite packages remain offline development tools and are excluded from production dependencies', () => {
 const pkg=require('../package.json');
 const lock=require('../package-lock.json');
 for(const name of ['sqlite','sqlite3']) {
  assert.equal(pkg.dependencies[name],undefined);
  assert.ok(pkg.devDependencies[name]);
  assert.equal(lock.packages[''].dependencies[name],undefined);
  assert.ok(lock.packages[''].devDependencies[name]);
  assert.equal(lock.packages[`node_modules/${name}`].dev,true);
 }
});
