const crypto = require('crypto');

const logStructured = (level, type, data) => {
  console.log(JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    type,
    ...data
  }));
};

const classifyDatabaseError = error => {
  let current = error;
  for (let depth = 0; current && depth < 4; depth++, current = current.cause) {
    const code = typeof current.code === 'string' ? current.code.toUpperCase() : '';
    const message = typeof current.message === 'string' ? current.message.toLowerCase() : '';
    if (/^(28P01|28000)$/.test(code) || /password authentication failed|authentication failed/.test(message)) return 'DATABASE_AUTHENTICATION';
    if (code === '3D000' || /database .* does not exist/.test(message)) return 'DATABASE_NOT_FOUND';
    if (/^DATABASE_SCHEMA_|^DATABASE_MIGRATION_/.test(code) || /required database (tables|columns|migration)/.test(message)) return 'DATABASE_SCHEMA_MISMATCH';
    if (code === '57014' || code === 'DATABASE_TIMEOUT' || /timeout|timed out|query read timeout/.test(message)) return 'DATABASE_TIMEOUT';
    if (/^08/.test(code) || /^(ECONNREFUSED|ECONNRESET|EHOSTUNREACH|ENETUNREACH|ENOTFOUND|EAI_AGAIN|EPIPE|ETIMEDOUT)$/.test(code) || /getaddrinfo|connection refused|connection terminated|connection reset/.test(message)) return 'DATABASE_NETWORK';
    if (/^(CERT_|ERR_TLS_|UNABLE_TO_VERIFY_LEAF_SIGNATURE|DEPTH_ZERO_SELF_SIGNED_CERT|SELF_SIGNED_CERT_IN_CHAIN)/.test(code) || /certificate|ssl|tls/.test(message)) return 'DATABASE_TLS';
  }
  return 'DATABASE_UNKNOWN';
};

const safeErrorMetadata = error => {
  const name = typeof error?.name === 'string' && /^[A-Za-z][A-Za-z0-9]{0,63}$/.test(error.name)
    ? error.name
    : 'Error';
  const code = typeof error?.code === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(error.code)
    ? error.code
    : 'UNKNOWN';
  const severity = typeof error?.severity === 'string' && /^[A-Z]{1,16}$/.test(error.severity)
    ? error.severity
    : 'UNKNOWN';
  return { error_name: name, error_code: code, error_severity: severity };
};

const requestLogger = (req, res, next) => {
  const suppliedRequestId = req.headers['x-request-id'];
  const reqId = typeof suppliedRequestId === 'string' && suppliedRequestId.length <= 64 && /^[A-Za-z0-9._-]+$/.test(suppliedRequestId)
    ? suppliedRequestId
    : `req_${crypto.randomUUID().substring(0, 8)}`;
  req.requestId = reqId;
  res.setHeader('X-Request-Id', reqId);

  const start = process.hrtime();

  res.on('finish', () => {
    const diff = process.hrtime(start);
    const durationMs = (diff[0] * 1e3 + diff[1] * 1e-6);

    const logData = {
      request_id: reqId,
      user_id: req.userId || null,
      method: req.method,
      // Never log query strings or concrete path segments, which may contain
      // credentials, reset tokens, phone numbers, or other user data.
      route: typeof req.route?.path === 'string' ? req.route.path : 'unmatched',
      duration_ms: durationMs,
      status_code: res.statusCode
    };

    if (durationMs > 500) {
      logStructured('WARNING', 'API_SLOW_ENDPOINT', logData);
    } else {
      logStructured('INFO', 'API_REQUEST', logData);
    }
  });

  next();
};

const logger = {
  info: (type, data) => logStructured('INFO', type, data),
  warn: (type, data) => logStructured('WARNING', type, data),
  error: (type, data) => logStructured('ERROR', type, data),
  
  logSecurityEvent: (event, data) => logStructured('WARNING', 'SECURITY_EVENT', { event, ...data }),
  logAuthFailure: (username, reason, data) => logStructured('WARNING', 'AUTH_FAILURE', { username, reason, ...data }),
  logPaymentFailure: (paymentId, error, data) => logStructured('ERROR', 'PAYMENT_FAILURE', { paymentId, error, ...data }),
  logAdminAction: (adminUserId, action, target, data) => logStructured('INFO', 'ADMIN_ACTION', { adminUserId, action, target, ...data })
};

module.exports = { requestLogger, logger, classifyDatabaseError };
module.exports.safeErrorMetadata = safeErrorMetadata;
