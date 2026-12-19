const { matchesSupabaseProjectRef } = require('../config');

const storageProjectRef = value => {
  if (typeof value !== 'string') return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    return host.match(/^([a-z0-9-]+)\.supabase\.co$/)?.[1] || null;
  } catch {
    return null;
  }
};

const assertNotRuntimeProject = (projectRef, runtimeDatabaseUrl, runtimeStorageUrl) => {
  if (matchesSupabaseProjectRef(runtimeDatabaseUrl, projectRef) || storageProjectRef(runtimeStorageUrl) === projectRef.toLowerCase()) {
    throw new Error('The approved test target must be different from the configured application Supabase project.');
  }
};

const requireNonProductionPostgresTarget = ({ url, projectRef, approved, runtimeDatabaseUrl = process.env.DATABASE_URL, runtimeStorageUrl = process.env.SUPABASE_URL }) => {
  if (!url || !projectRef || approved !== 'dedicated-non-production') {
    throw new Error('An explicit dedicated non-production PostgreSQL URL, project reference, and approval are required.');
  }
  if (!matchesSupabaseProjectRef(url, projectRef)) {
    throw new Error('PostgreSQL URL does not match the explicitly approved non-production project reference.');
  }
  assertNotRuntimeProject(projectRef, runtimeDatabaseUrl, runtimeStorageUrl);
  return url;
};

const requireNonProductionStorageTarget = ({ url, secretKey, projectRef, approved, runtimeDatabaseUrl = process.env.DATABASE_URL, runtimeStorageUrl = process.env.SUPABASE_URL }) => {
  if (!url || !secretKey || !projectRef || approved !== 'dedicated-non-production') {
    throw new Error('An explicit dedicated non-production Storage URL, secret key, project reference, and approval are required.');
  }
  if (typeof projectRef !== 'string' || !/^[a-z0-9-]+$/i.test(projectRef)) {
    throw new Error('Storage project reference must be a valid Supabase project reference.');
  }
  if (storageProjectRef(url) !== projectRef.toLowerCase()) {
    throw new Error('Storage URL does not match the explicitly approved non-production project reference.');
  }
  assertNotRuntimeProject(projectRef, runtimeDatabaseUrl, runtimeStorageUrl);
  return { url, secretKey, projectRef };
};

module.exports = { requireNonProductionPostgresTarget, requireNonProductionStorageTarget };
