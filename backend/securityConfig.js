const fs = require('fs');
const path = require('path');

function validateJwtSecret(secret) {
  if (typeof secret !== 'string' || secret.length < 32 ||
      /HELLO_WORLD|your_jwt_secret|change.?me|placeholder/i.test(secret)) {
    throw new Error('JWT_SECRET must contain at least 32 characters and must not be a placeholder. Generate a unique random secret.');
  }
  return secret;
}

function postgresTlsOptions(env = process.env) {
  let ca = env.PG_CA_CERT ? env.PG_CA_CERT.replace(/\\n/g, '\n') : undefined;
  if (!ca && env.PG_CA_CERT_PATH) {
    const certificatePath = path.isAbsolute(env.PG_CA_CERT_PATH)
      ? env.PG_CA_CERT_PATH
      : path.resolve(__dirname, env.PG_CA_CERT_PATH);
    ca = fs.readFileSync(certificatePath, 'utf8');
  }
  return { rejectUnauthorized: true, ...(ca ? { ca } : {}) };
}

module.exports = { validateJwtSecret, postgresTlsOptions };
