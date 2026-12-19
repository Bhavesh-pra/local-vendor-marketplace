const { REQUIRED_MIGRATION_ID, getMissingRequiredTables, getMissingRequiredColumns } = require('./requiredSchema');
const { logger } = require('./middleware/logger');

const DEFAULT_READINESS_TIMEOUT_MS = 15_000;
const READINESS_QUERY_TIMEOUT_MS = 5_000;

const withDeadline = (operation, deadline) => {
  const remainingMs = deadline - Date.now();
  if (remainingMs <= 0) return Promise.reject(Object.assign(new Error('Readiness deadline exceeded.'), { code: 'READINESS_TIMEOUT' }));

  let timer;
  return Promise.race([
    Promise.resolve(operation),
    new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error('Readiness deadline exceeded.'), { code: 'READINESS_TIMEOUT' })), remainingMs);
    }),
  ]).finally(() => clearTimeout(timer));
};


const readinessGet = (database, sql, params = []) => database.getWithTimeout
  ? database.getWithTimeout(sql, params, READINESS_QUERY_TIMEOUT_MS)
  : database.get(sql, params);
const readinessAll = (database, sql, params = []) => database.allWithTimeout
  ? database.allWithTimeout(sql, params, READINESS_QUERY_TIMEOUT_MS)
  : database.all(sql, params);
const withReadinessQueryTimeout = database => Object.assign(Object.create(database), {
  all: (sql, params) => readinessAll(database, sql, params),
});
const getMissingTablesWithTimeout = database => getMissingRequiredTables(withReadinessQueryTimeout(database));
const getMissingColumnsWithTimeout = database => getMissingRequiredColumns(withReadinessQueryTimeout(database));

const createReadinessResult = async ({ database, checkStorage, timeoutMs = DEFAULT_READINESS_TIMEOUT_MS }) => {
  if (!database) return { statusCode: 503, code: 'DATABASE_UNAVAILABLE' };

  const deadline = Date.now() + timeoutMs;
  try {
    await withDeadline(readinessGet(database, 'SELECT 1'), deadline);
    const missingTables = await withDeadline(getMissingTablesWithTimeout(database), deadline);
    if (missingTables.length) return { statusCode: 503, code: 'SCHEMA_NOT_READY' };
    const missingColumns = await withDeadline(getMissingColumnsWithTimeout(database), deadline);
    if (missingColumns.length) return { statusCode: 503, code: 'SCHEMA_NOT_READY' };

    const migration = await withDeadline(
      readinessGet(database, 'SELECT id FROM app_schema_migrations WHERE id = ?', [REQUIRED_MIGRATION_ID]),
      deadline,
    );
    if (!migration) return { statusCode: 503, code: 'SCHEMA_NOT_READY' };
    if (checkStorage) await withDeadline(Promise.resolve().then(checkStorage), deadline);

    return { statusCode: 200, code: 'READY' };
  } catch (error) {
    return {
      statusCode: 503,
      code: error.code === 'READINESS_TIMEOUT' ? 'READINESS_TIMEOUT' : error.code === 'STORAGE_UNAVAILABLE' ? 'STORAGE_UNAVAILABLE' : 'DATABASE_UNAVAILABLE',
      error,
    };
  }
};

const registerHealthRoutes = (app, {
  getDatabase,
  checkStorage,
  timeoutMs = DEFAULT_READINESS_TIMEOUT_MS,
  logError = logger.error,
} = {}) => {
  app.get('/api/health', (req, res) => {
    res.status(200).json({ success: true, status: 'OK', uptime: process.uptime() });
  });

  app.get('/api/live', (req, res) => {
    const start = Date.now();
    setTimeout(() => {
      const delay = Date.now() - start;
      const isResponsive = delay < 1_000;
      res.status(isResponsive ? 200 : 503).json({
        success: isResponsive,
        status: isResponsive ? 'live' : 'unresponsive',
        event_loop_delay_ms: delay,
      });
    }, 0);
  });

  app.get('/api/ready', async (req, res) => {
    const result = await createReadinessResult({
      database: getDatabase?.(),
      checkStorage,
      timeoutMs,
    });

    if (result.error) {
      logError('READINESS_CHECK_FAILED', {
        request_id: req.requestId || 'req_unknown',
        failure_code: result.code,
        error_name: result.error.name,
        error_code: typeof result.error.code === 'string' ? result.error.code : 'UNKNOWN',
      });
    }

    if (result.statusCode === 200) {
      return res.status(200).json({
        success: true,
        status: 'ready',
        code: result.code,
        request_id: req.requestId || 'req_unknown',
      });
    }

    return res.status(503).json({
      success: false,
      status: 'not_ready',
      code: result.code,
      message: 'The service is temporarily unavailable.',
      request_id: req.requestId || 'req_unknown',
    });
  });
};

module.exports = {
  DEFAULT_READINESS_TIMEOUT_MS,
  READINESS_QUERY_TIMEOUT_MS,
  withDeadline,
  createReadinessResult,
  registerHealthRoutes,
};
