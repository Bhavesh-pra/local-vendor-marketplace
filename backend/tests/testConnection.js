const { requireNonProductionPostgresTarget } = require('../scripts/nonProductionTarget');
const { postgresTlsOptions } = require('../securityConfig');

function testConnection(options) {
  if (options.projectRef === 'local-fixture') {
    if (options.approved !== 'dedicated-non-production' ||
        !/^postgresql:\/\/postgres:[a-f0-9-]{36}@127\.0\.0\.1:55487\/p5_test$/.test(options.url)) {
      throw new Error('Expected the isolated loopback PostgreSQL fixture.');
    }
    return { connectionString: options.url, ssl: false };
  }
  return { connectionString: requireNonProductionPostgresTarget(options), ssl: postgresTlsOptions() };
}
module.exports = { testConnection };
