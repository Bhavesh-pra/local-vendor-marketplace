import { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import { setAuthToken, saveRefreshToken, logoutSession } from '../lib/axios.js';
import { getItem, setItem, removeItem } from '../utils/storage.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUserState] = useState(() => getItem('user'));
  const [token, setTokenState] = useState(() => {
    const value = getItem('token');
    setAuthToken(value);
    return value;
  });

  /**
   * Called by pages after a successful authService.login() response.
   * Updates memory, localStorage, and the Axios interceptor.
   * @param {{ userId: number, username: string, role: string, token: string }} userData
   */
  const setUser = useCallback((userData) => {
    const { token: newToken, refreshToken, ...userFields } = userData;
    if (refreshToken) saveRefreshToken(refreshToken);
    setTokenState(newToken);
    setUserState(userFields);
    setItem('token', newToken);
    setItem('user', userFields);
    setAuthToken(newToken);
  }, []);

  /**
   * Clear auth state — purely state management, no API call.
   * Called by logout actions anywhere in the app.
   */
  const clearUser = useCallback(() => {
    if (token) logoutSession(token).catch(() => { /* Local sign-out still completes when offline. */ });
    setTokenState(null);
    setUserState(null);
    removeItem('token');
    removeItem('user');
    setAuthToken(null);
  }, [token]);

  useEffect(() => {
    const expired = () => { setTokenState(null); setUserState(null); };
    const refreshed = event => {
      const data = event.detail;
      setUser({ token: data.jwtToken, refreshToken: data.refreshToken, userId: data.userId, username: data.username, role: data.role });
    };
    window.addEventListener('auth-expired', expired);
    window.addEventListener('auth-refreshed', refreshed);
    return () => { window.removeEventListener('auth-expired', expired); window.removeEventListener('auth-refreshed', refreshed); };
  }, [setUser]);

  const value = useMemo(
    () => ({
      user,
      token,
      isAuthenticated: !!token,
      setUser,
      clearUser,
    }),
    [user, token, setUser, clearUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** @returns {ReturnType<typeof useMemo>} */
export function useAuthContext() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuthContext must be used inside <AuthProvider>');
  return ctx;
}
