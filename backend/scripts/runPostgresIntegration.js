const path = require('node:path');
const { spawnSync } = require('node:child_process');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env'), quiet: true });

if (!process.env.PG_TEST_DATABASE_URL || !process.env.PG_TEST_PROJECT_REF ||
    process.env.PG_TEST_DATABASE_APPROVED !== 'dedicated-non-production') {
  console.error('PostgreSQL integration requires a dedicated test URL, project reference and explicit approval. No tests ran.');
  process.exit(1);
}

const suites = [
  'postgresIntegration.test.js',
  'financeMetrics.test.js',
  'passwordChange.test.js',
  'criticalSecurity.test.js',
  'recommendation.test.js',
  'supplierAnalytics.test.js',
  'supplierPerformance.test.js',
  'telemetry.test.js',
  'inventory.test.js',
  'forecasting.test.js',
  'operationsMetrics.test.js',
  'dashboard.test.js',
  'authRegression.test.js',
  'hardening.test.js',
  'discovery.test.js',
  'analytics.test.js',
  'coupons.test.js',
];
const result = spawnSync(process.execPath, [
  '--test',
  ...suites.map(file => path.join(__dirname, '../tests', file)),
], {
  cwd: path.resolve(__dirname, '..'),
  env: { ...process.env, RUN_POSTGRES_INTEGRATION: 'true' },
  stdio: 'inherit',
});

process.exitCode = result.status === null ? 1 : result.status;
