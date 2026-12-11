import { getAuthTokenGeneration } from '../lib/axios.js';

const pendingGets = new Map();

/** Share only an in-flight read, scoped to the current authenticated session. */
export function getOnce(key, request) {
  const sessionKey = `${getAuthTokenGeneration()}:${key}`;
  const pending = pendingGets.get(sessionKey);
  if (pending) return pending;

  const current = Promise.resolve().then(request);
  pendingGets.set(sessionKey, current);
  current.then(
    () => { if (pendingGets.get(sessionKey) === current) pendingGets.delete(sessionKey); },
    () => { if (pendingGets.get(sessionKey) === current) pendingGets.delete(sessionKey); }
  );
  return current;
}

/** Make a subsequent read after a write start a fresh request. */
export function invalidatePendingGetsStartingWith(keyPrefix) {
  const prefix = `${getAuthTokenGeneration()}:${keyPrefix}`;
  for (const key of pendingGets.keys()) {
    if (key.startsWith(prefix)) pendingGets.delete(key);
  }
}
