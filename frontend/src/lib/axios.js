/**
 * lib/axios.js — Infrastructure layer
 *
 * Exports the configured Axios instance and a setAuthToken() function.
 * This is the ONLY file that creates or configures an Axios instance.
 *
 * Token flow:
 *  - AuthContext calls setAuthToken(token) after login / hydration.
 *  - AuthContext calls setAuthToken(null) on logout.
 *  - The request interceptor reads the module-level variable — never localStorage.
 *  - localStorage is only read once at app startup (in AuthContext.initFromStorage).
 */

import axios from 'axios';
import { removeItem } from '../utils/storage.js';

/** Module-level token — runtime source of truth. */
let authToken = null;
let authTokenGeneration = 0;

/**
 * Update the in-memory auth token.
 * Called by AuthContext; never called by services or components.
 * @param {string|null} token
 */
export function setAuthToken(token) {
  const nextToken = token ?? null;
  if (authToken !== nextToken) authTokenGeneration += 1;
  authToken = nextToken;
}

/** Monotonic session identity for safely scoping in-flight service requests. */
export function getAuthTokenGeneration() {
  return authTokenGeneration;
}

/** Configured Axios instance */
const axiosInstance = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

/** Request interceptor — attach Bearer token from memory */
axiosInstance.interceptors.request.use(
  (config) => {
    if (authToken) {
      config.headers.Authorization = `Bearer ${authToken}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

let refreshPromise = null;
export function saveRefreshToken(value) {
  try { if (value) sessionStorage.setItem('refreshToken', value); else sessionStorage.removeItem('refreshToken'); } catch { /* Storage may be disabled. */ }
}
function readRefreshToken() {
  try { return sessionStorage.getItem('refreshToken'); } catch { return null; }
}
export async function logoutSession(token) {
  const refreshToken = readRefreshToken();
  saveRefreshToken(null);
  await axios.post(`${import.meta.env.VITE_API_BASE_URL || ''}/logout/`, { refreshToken }, { headers: { Authorization: `Bearer ${token}` } });
}
axiosInstance.interceptors.response.use(
  response => response,
  async error => {
    const config = error.config;
    if (error.response?.status !== 401) return Promise.reject(error);
    const refreshToken = readRefreshToken();
    if (refreshToken && config && !config._retried) {
      config._retried = true;
      try {
        if (!refreshPromise) {
          refreshPromise = axios.post(`${import.meta.env.VITE_API_BASE_URL || ''}/refresh/`, { refreshToken })
            .then(({ data }) => {
              setAuthToken(data.jwtToken);
              saveRefreshToken(data.refreshToken);
              window.dispatchEvent(new CustomEvent('auth-refreshed', { detail: data }));
              return data.jwtToken;
            }).finally(() => { refreshPromise = null; });
        }
        config.headers.Authorization = `Bearer ${await refreshPromise}`;
        return axiosInstance(config);
      } catch { /* Clear expired session below. */ }
    }
    setAuthToken(null);
    saveRefreshToken(null);
    removeItem('token'); removeItem('user');
    window.dispatchEvent(new Event('auth-expired'));
    return Promise.reject(error);
  }
);
export default axiosInstance;
