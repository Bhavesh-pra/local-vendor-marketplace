const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

// Never initialize or mutate the developer's configured database. Each old test
// script receives a migrated temporary snapshot and creates its own working copy.
async function run() {
  const root = path.resolve(__dirname, '..');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shopcart-regression-'));
  const fixture = path.join(dir, 'fixture.sqlite');
  const original = path.join(root, 'ecommerce.sqlite');
  if (fs.existsSync(original)) fs.copyFileSync(original, fixture);
  process.env.USE_POSTGRES = 'false';
  process.env.DATABASE_PATH = fixture;
  const db = await require('../db').initDb();
  await db.close();
  const names = ['returns','returnsWorkflow','reviewTrust','coupons','notifications','trust','dashboard','inventory','purchaseOrders','supplierPerformance','forecasting','operationsMetrics','analytics','operational','supplierAnalytics','payments','financeMetrics','hardening','discovery','recommendation','search_quality','telemetry'];
  let failures = 0;
  for (const name of names) {
    const result = spawnSync(process.execPath, [`tests/${name}.test.js`], {
      cwd: root, encoding: 'utf8', timeout: 60000,
      env: { ...process.env, TEST_DATABASE_PATH: fixture, USE_POSTGRES: 'false' },
    });
    const output = (result.stdout || '') + (result.stderr || '');
    const failed = result.status !== 0 || /^.*\bFAIL(?:URE)?\s*:/m.test(output);
    console.log(`${failed ? 'FAIL' : 'PASS'} ${name}`);
    if (failed) { failures++; console.log(output); }
  }
  const critical = spawnSync(process.execPath, ['--test','tests/criticalSecurity.test.js','tests/checkoutRegression.test.js'], { cwd: root, stdio: 'inherit', env: process.env });
  if (critical.status !== 0) failures++;
  // Deliberately leave failed fixtures in the OS temp directory for diagnosis.
  console.log(`Regression scripts finished: ${failures} failing groups. Temporary fixture: ${dir}`);
  process.exitCode = failures ? 1 : 0;
}
run().catch(error => { console.error(error); process.exitCode = 1; });
