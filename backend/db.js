const { Pool } = require('pg');
const { createPgAdapter } = require('./pgAdapter');
const { apiDatabaseUrl, getPostgresTimeoutSettings, isSupabasePostgresUrl } = require('./config');
const { postgresTlsOptions } = require('./securityConfig');
const { logger } = require('./middleware/logger');
const { assertRequiredSchema } = require('./requiredSchema');
const { scheduleTelemetryRetention } = require('./services/telemetryRetention');

let database = null;

const attachPostgresPoolErrorHandler = (pool, logError = logger.error) => {
  pool.on('error', (error, client) => logError('PG_POOL_IDLE_CLIENT_ERROR', {
    database_engine: 'postgresql',
    error_name: error?.name === 'Error' ? 'Error' : 'DatabaseError',
    error_code: typeof error?.code === 'string' && /^[A-Z0-9_-]{1,32}$/.test(error.code) ? error.code : 'UNKNOWN',
    severity: typeof error?.severity === 'string' && /^[A-Z]+$/.test(error.severity) ? error.severity : 'UNKNOWN',
    client_process_id: Number.isInteger(client?.processID) ? client.processID : null,
    pool: { total_count: pool.totalCount, idle_count: pool.idleCount, waiting_count: pool.waitingCount },
    recovery_policy: 'pg removes the errored idle client; future operations may reconnect; current operations are never replayed',
  }));
  return pool;
};

const wrapDbWithTelemetry = db => {
  for (const method of ['run', 'get', 'all', 'exec']) {
    const original = db[method].bind(db);
    db[method] = async (...args) => {
      const start = process.hrtime();
      try { return await original(...args); }
      finally {
        const [seconds, nanos] = process.hrtime(start);
        const durationMs = seconds * 1e3 + nanos / 1e6;
        if (durationMs > 200) console.warn(JSON.stringify({ timestamp: new Date().toISOString(), level: 'WARNING', type: 'DB_SLOW_QUERY', duration_ms: durationMs }));
      }
    };
  }
};

const initDb = async () => {
  if (database) return database;
  if (!isSupabasePostgresUrl(process.env.DATABASE_URL)) throw new Error('A valid Supabase PostgreSQL DATABASE_URL is required.');

  const pool = attachPostgresPoolErrorHandler(new Pool({
    connectionString: apiDatabaseUrl(),
    ssl: postgresTlsOptions(),
    ...getPostgresTimeoutSettings(),
  }));
  let startupStage = 'database_connection';
  try {
    const client = await pool.connect();
    client.release();
    const db = createPgAdapter(pool);
    wrapDbWithTelemetry(db);
    startupStage = 'required_schema_validation';
    await assertRequiredSchema(db);
    startupStage = 'telemetry_scheduler_initialization';
    scheduleTelemetryRetention(db);
    database = db;
    logger.info('SUPABASE_POSTGRES_CONNECTED');
    return database;
  } catch (error) {
    await pool.end().catch(() => {});
    if (error && typeof error === 'object' && !error.startupStage) error.startupStage = startupStage;
    throw error;
  }
};

const getDb = () => database;
module.exports = { initDb, getDb, attachPostgresPoolErrorHandler };
