const { spawnSync } = require('node:child_process');
const path = require('node:path');
const suites = ['configValidation.test.js','criticalSecurity.test.js','adminUploadValidation.test.js','reviewUploadValidation.test.js','loggerSafety.test.js','pgPoolResilience.test.js','runtimeHealth.test.js','runtimeLifecycle.test.js','runtimeMetrics.test.js','requiredSchema.test.js','migrationRunner.test.js','dockerRuntimeConfig.test.js','telemetryRetention.test.js','supabaseSecurityMigration.test.js','supabaseStorage.test.js','supabaseMediaCsp.test.js','nonProductionTarget.test.js','scriptSafety.test.js','mediaMigration.test.js','mediaReferenceMigration.test.js','parityCoverage.test.js','supplierAnalytics.test.js','telemetry.test.js','inventory.test.js','forecasting.test.js','operationsMetrics.test.js','dashboard.test.js','authRegression.test.js','googleLogin.test.js','hardening.test.js','discovery.test.js','shopping.test.js','deals.test.js','shop.test.js','club.test.js','care.test.js','search_quality.test.js','operational.test.js','analytics.test.js','codPayment.test.js','orderLifecycle.test.js','coupons.test.js','runtimeDatabaseBoundary.test.js'];
const result = spawnSync(process.execPath, ['--test', ...suites.map(file => path.join('tests', file))], {
  cwd: path.resolve(__dirname, '..'),
  env: { ...process.env, RUN_POSTGRES_INTEGRATION: '' },
  stdio: 'inherit',
});
process.exitCode = result.status === null ? 1 : result.status;
