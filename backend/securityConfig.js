function validateJwtSecret(secret) {
  if (typeof secret !== 'string' || secret.length < 32 ||
      /HELLO_WORLD|your_jwt_secret|change.?me|placeholder/i.test(secret)) {
    throw new Error('JWT_SECRET must contain at least 32 characters and must not be a placeholder. Generate a unique random secret.');
  }
  return secret;
}

function postgresTlsOptions(env = process.env) {
  return { rejectUnauthorized: true, ...(env.PG_CA_CERT ? { ca: env.PG_CA_CERT.replace(/\\n/g, '\n') } : {}) };
}

module.exports = { validateJwtSecret, postgresTlsOptions };
