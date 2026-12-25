const { validateJwtSecret } = require('./securityConfig');

const DEFAULT_POSTGRES_TIMEOUTS = Object.freeze({
  max: 10,
  connectionTimeoutMillis: 10_000,
  statement_timeout: 120_000,
  query_timeout: 130_000,
});

const MAX_TIMEOUT_MS = 2_147_483_647;

const parsePoolMax = (env) => {
  const raw = env.PG_POOL_MAX;
  if (raw === undefined || raw === '') return DEFAULT_POSTGRES_TIMEOUTS.max;
  if (!/^[0-9]+$/.test(raw)) {
    throw new Error('PG_POOL_MAX must be an integer between 1 and 100.');
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1 || value > 100) {
    throw new Error('PG_POOL_MAX must be an integer between 1 and 100.');
  }
  return value;
};

const parseTimeout = (env, key, defaultValue) => {
  const raw = env[key];
  if (raw === undefined || raw === '') return defaultValue;
  if (!/^[0-9]+$/.test(raw)) {
    throw new Error(`${key} must be an integer between 1000 and ${MAX_TIMEOUT_MS} milliseconds.`);
  }

  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1000 || value > MAX_TIMEOUT_MS) {
    throw new Error(`${key} must be an integer between 1000 and ${MAX_TIMEOUT_MS} milliseconds.`);
  }
  return value;
};

const getPostgresTimeoutSettings = (env = process.env) => {
  const settings = {
    max: parsePoolMax(env),
    connectionTimeoutMillis: parseTimeout(env, 'PG_CONNECTION_TIMEOUT_MS', DEFAULT_POSTGRES_TIMEOUTS.connectionTimeoutMillis),
    statement_timeout: parseTimeout(env, 'PG_STATEMENT_TIMEOUT_MS', DEFAULT_POSTGRES_TIMEOUTS.statement_timeout),
    query_timeout: parseTimeout(env, 'PG_QUERY_TIMEOUT_MS', DEFAULT_POSTGRES_TIMEOUTS.query_timeout),
  };

  if (settings.query_timeout <= settings.statement_timeout) {
    throw new Error('PG_QUERY_TIMEOUT_MS must be greater than PG_STATEMENT_TIMEOUT_MS so PostgreSQL can cancel timed-out statements before the client deadline.');
  }
  return settings;
};

const isPostgresUrl = (value) => {
  if (typeof value !== 'string' || value.trim() !== value || value.length === 0) return false;

  try {
    const parsed = new URL(value);
    return ['postgres:', 'postgresql:'].includes(parsed.protocol) && Boolean(parsed.hostname);
  } catch {
    return false;
  }
};

const isSupabasePostgresUrl = value => {
  if (!isPostgresUrl(value)) return false;
  const hostname = new URL(value).hostname.toLowerCase();
  return /^db\.[a-z0-9-]+\.supabase\.co$/.test(hostname) || /^[a-z0-9-]+\.pooler\.supabase\.com$/.test(hostname);
};

const matchesSupabaseProjectRef = (value, projectRef) => {
  if (!isSupabasePostgresUrl(value) || typeof projectRef !== 'string' || !/^[a-z0-9-]+$/i.test(projectRef)) return false;
  const parsed = new URL(value);
  const host = parsed.hostname.toLowerCase();
  if (host === `db.${projectRef.toLowerCase()}.supabase.co` || host.startsWith(`${projectRef.toLowerCase()}.`)) return true;
  // Supabase shared pooler hosts are regional; the project ref is the final
  // component of the username (for example postgres.<project-ref>).
  try { return decodeURIComponent(parsed.username).split('.').at(-1)?.toLowerCase() === projectRef.toLowerCase(); }
  catch { return false; }
};

const validateEnvironment = (env = process.env) => {
  if (env.USE_POSTGRES !== undefined) throw new Error('USE_POSTGRES is obsolete; the application requires Supabase PostgreSQL. Remove this variable.');
  if (env.DATABASE_PATH !== undefined) throw new Error('DATABASE_PATH is obsolete; the application does not use local database files. Remove this variable.');
  const requiredEnv = ['JWT_SECRET', 'FRONTEND_URL', 'PORT', 'NODE_ENV', 'DATABASE_URL'];
  requiredEnv.push('SUPABASE_URL', 'SUPABASE_SECRET_KEY');

  for (const key of requiredEnv) {
    if (!env[key]) {
      throw new Error(`${key} is required${key === 'DATABASE_URL' ? ' (Supabase PostgreSQL connection URL)' : ''}.`);
    }
  }

  if (!/^[0-9]+$/.test(env.PORT) || Number(env.PORT) < 1 || Number(env.PORT) > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.');
  }
  let frontendUrl;
  try { frontendUrl = new URL(env.FRONTEND_URL); } catch {
    throw new Error('FRONTEND_URL must be a valid absolute URL.');
  }
  if (!['http:', 'https:'].includes(frontendUrl.protocol) || !frontendUrl.hostname) {
    throw new Error('FRONTEND_URL must be a valid absolute HTTP or HTTPS URL.');
  }
  if (frontendUrl.origin !== env.FRONTEND_URL) {
    throw new Error('FRONTEND_URL must be a normalized origin without a path, query, fragment, or trailing slash.');
  }
  if (!['development', 'test', 'production'].includes(env.NODE_ENV)) {
    throw new Error('NODE_ENV must be development, test, or production.');
  }

  if (!isSupabasePostgresUrl(env.DATABASE_URL)) {
    throw new Error('DATABASE_URL must be a Supabase PostgreSQL URL using postgres:// or postgresql:// and a Supabase database host.');
  }
  let storageUrl;
  try { storageUrl = new URL(env.SUPABASE_URL); } catch {
    throw new Error('SUPABASE_URL must be a valid absolute HTTPS URL.');
  }
  if (storageUrl.protocol !== 'https:' || !storageUrl.hostname) {
    throw new Error('SUPABASE_URL must be a valid absolute HTTPS URL.');
  }
  const storageProject = storageUrl.hostname.toLowerCase().match(/^([a-z0-9-]+)\.supabase\.co$/);
  if (!storageProject) {
    throw new Error('SUPABASE_URL must use the Supabase project URL host (<project-ref>.supabase.co).');
  }
  if (!matchesSupabaseProjectRef(env.DATABASE_URL, storageProject[1])) {
    throw new Error('DATABASE_URL and SUPABASE_URL must belong to the same Supabase project.');
  }

  getPostgresTimeoutSettings(env);
  validateJwtSecret(env.JWT_SECRET);
  return { database: 'supabase-postgresql' };
};

// Serverless instances must not reserve a Supabase session between requests.
// The adapter uses unnamed queries and pins a client for each explicit transaction.
function apiDatabaseUrl(env = process.env) {
  if (env.VERCEL !== '1') return env.DATABASE_URL;
  const url = new URL(env.DATABASE_URL);
  if (!url.hostname.toLowerCase().endsWith('.pooler.supabase.com') ||
      (url.port && url.port !== '5432')) return env.DATABASE_URL;
  url.port = '6543';
  return url.href;
}

module.exports = {
  apiDatabaseUrl,
  validateEnvironment,
  isPostgresUrl,
  isSupabasePostgresUrl,
  matchesSupabaseProjectRef,
  getPostgresTimeoutSettings,
  DEFAULT_POSTGRES_TIMEOUTS,
};
