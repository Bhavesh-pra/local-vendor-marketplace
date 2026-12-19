const DEFAULT_SHUTDOWN_TIMEOUT_MS = 10_000;
const { safeErrorMetadata } = require('./middleware/logger');

const getStartupFailureEvent = startupStage => {
  if (startupStage === 'required_schema_validation') return 'DATABASE_SCHEMA_VALIDATION_FAILED';
  if (startupStage === 'telemetry_scheduler_initialization') return 'DATABASE_STARTUP_INITIALIZATION_FAILED';
  return 'DB_CONNECTION_ERROR';
};

const createGracefulShutdown = ({
  getServer,
  waitForStartup = () => undefined,
  closeDatabase,
  logger,
  exit = code => process.exit(code),
  timeoutMs = DEFAULT_SHUTDOWN_TIMEOUT_MS,
}) => {
  let shutdownPromise;
  return (signal) => {
    if (shutdownPromise) return shutdownPromise;
    logger.info('SHUTDOWN_SIGNAL_RECEIVED', { signal });

    shutdownPromise = new Promise(resolve => {
      let finished = false;
      const finish = code => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        exit(code);
        resolve(code);
      };
      const timer = setTimeout(() => {
        logger.warn('SHUTDOWN_FORCED', { reason: 'Timeout closing server' });
        finish(1);
      }, timeoutMs);

      (async () => {
        let shutdownError;
        let server;
        try {
          await waitForStartup();
        } catch (error) {
          shutdownError = error;
        }
        try {
          server = getServer();
        } catch (error) {
          shutdownError ||= error;
        }
        if (server?.listening) {
          try {
            await new Promise((resolveClose, rejectClose) => {
              server.close(error => error ? rejectClose(error) : resolveClose());
            });
            logger.info('HTTP_SERVER_CLOSED');
          } catch (error) {
            shutdownError ||= error;
          }
        }
        try {
          await closeDatabase();
          logger.info('DATABASE_CLOSED');
        } catch (error) {
          shutdownError ||= error;
        }
        if (shutdownError) {
          logger.error('SHUTDOWN_ERROR', safeErrorMetadata(shutdownError));
          finish(1);
          return;
        }
        logger.info('GRACEFUL_SHUTDOWN_COMPLETE');
        finish(signal === 'SIGTERM' || signal === 'SIGINT' ? 0 : 1);
      })();
    });
    return shutdownPromise;
  };
};

module.exports = { DEFAULT_SHUTDOWN_TIMEOUT_MS, createGracefulShutdown, getStartupFailureEvent };
