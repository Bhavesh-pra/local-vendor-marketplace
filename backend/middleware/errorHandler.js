const { logger, safeErrorMetadata } = require('./logger');

const errorHandler = (err, req, res, next) => {
  const reqId = req.requestId || 'req_unknown';
  const candidateStatus = Number(err.status || err.statusCode);
  const statusCode = Number.isInteger(candidateStatus) && candidateStatus >= 400 && candidateStatus <= 599
    ? candidateStatus
    : 500;
  
  logger.error('UNHANDLED_EXCEPTION', {
    request_id: reqId,
    status: statusCode,
    ...safeErrorMetadata(err)
  });

  if (res.headersSent) return next?.(err);

  const knownPublicCodes = new Set(['DATABASE_TIMEOUT', 'DATABASE_TRANSACTION_CLEANUP_FAILED']);
  const responseBody = {
    success: false,
    code: statusCode >= 500
      ? (knownPublicCodes.has(err.code) ? err.code : 'INTERNAL_SERVER_ERROR')
      : (err.code || 'REQUEST_FAILED'),
    message: statusCode >= 500 ? 'An unexpected error occurred.' : (err.message || 'Request failed.'),
    request_id: reqId
  };

  res.status(statusCode).json(responseBody);
};

module.exports = errorHandler;
