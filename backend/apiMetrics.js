const { logger } = require('./middleware/logger');

const HEALTH_PROBE_PATHS = new Set(['/api/health', '/api/live', '/api/ready']);

const isExcludedFromApiMetrics = (req) =>
  HEALTH_PROBE_PATHS.has(req.path) ||
  req.path.startsWith('/uploads') ||
  req.path.startsWith('/static') ||
  req.path === '/favicon.ico';

const createApiMetricsMiddleware = (database, {
  logError = logger.error,
  now = Date.now,
  failureLogIntervalMs = 60_000,
} = {}) => {
  let failuresSinceLastLog = 0;
  let lastFailureLogAt = null;

  return (req, res, next) => {
    const start = process.hrtime();
    res.once('finish', () => {
      if (isExcludedFromApiMetrics(req)) return;

      const diff = process.hrtime(start);
      const durationMs = diff[0] * 1e3 + diff[1] * 1e-6;
      Promise.resolve().then(() => database.run(`
        INSERT INTO api_metrics (method, path, status_code, duration_ms)
        VALUES (?, ?, ?, ?)
      `, [req.method, req.path, res.statusCode, durationMs])).catch(error => {
        failuresSinceLastLog += 1;
        const time = now();
        if (lastFailureLogAt !== null && time - lastFailureLogAt < failureLogIntervalMs) return;

        const errorCode = typeof error?.code === 'string' && /^[A-Z0-9_-]{1,32}$/.test(error.code)
          ? error.code
          : 'UNKNOWN';
        logError('API_METRIC_WRITE_FAILED', {
          database_engine: 'postgresql',
          failure_count_since_last_log: failuresSinceLastLog,
          error_code: errorCode,
          method: req.method,
          path: req.path,
          response_status: res.statusCode,
        });
        failuresSinceLastLog = 0;
        lastFailureLogAt = time;
      });
    });
    next();
  };
};

module.exports = { createApiMetricsMiddleware, isExcludedFromApiMetrics, HEALTH_PROBE_PATHS };
