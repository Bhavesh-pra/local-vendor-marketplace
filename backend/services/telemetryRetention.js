const RETENTION_INTERVAL_MS = 24 * 60 * 60 * 1000;

const pruneTelemetry = async database => {
  const apiCutoff = "CURRENT_TIMESTAMP - INTERVAL '30 days'";
  const eventCutoff = "CURRENT_TIMESTAMP - INTERVAL '90 days'";
  const today = "TO_CHAR(created_at, 'YYYY-MM-DD')";
  const beforeToday = 'created_at < CURRENT_DATE';

  await database.run(`
    INSERT OR IGNORE INTO daily_api_metrics
      (date, method, path, status_code, request_count, avg_duration_ms, max_duration_ms)
    SELECT ${today}, method, path, status_code, COUNT(*), AVG(duration_ms), MAX(duration_ms)
    FROM api_metrics WHERE ${beforeToday}
    GROUP BY ${today}, method, path, status_code
  `);
  await database.run(`DELETE FROM api_metrics WHERE created_at < ${apiCutoff}`);
  await database.run(`
    INSERT OR IGNORE INTO daily_event_metrics
      (date, event_name, product_id, category_id, event_count)
    SELECT ${today}, event_name, IFNULL(product_id, -1), IFNULL(category_id, -1), COUNT(*)
    FROM analytics_events WHERE ${beforeToday}
    GROUP BY ${today}, event_name, product_id, category_id
  `);
  await database.run(`DELETE FROM analytics_events WHERE created_at < ${eventCutoff}`);
};

const scheduleTelemetryRetention = (database, {
  intervalMs = RETENTION_INTERVAL_MS,
  logError = (...args) => console.error(...args),
} = {}) => {
  const timer = setInterval(() => {
    pruneTelemetry(database).catch(error => logError('TELEMETRY_RETENTION_FAILED', {
      database_engine: 'postgresql',
      error_code: typeof error?.code === 'string' ? error.code : 'UNKNOWN',
    }));
  }, intervalMs);
  timer.unref?.();

  const close = database.close.bind(database);
  database.close = async (...args) => {
    clearInterval(timer);
    return close(...args);
  };
  return timer;
};

module.exports = { RETENTION_INTERVAL_MS, pruneTelemetry, scheduleTelemetryRetention };
