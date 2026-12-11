import { useCallback, useEffect, useState } from 'react';
import { AuthContext } from './authContext.js';
import { setUnauthorizedHandler, TOKEN_STORAGE_KEY } from '../services/apiClient.js';
import * as authService from '../services/authService.js';

/**
 * Provides authentication state and session restoration using Bearer JWT.
 * Note: Storing JWTs in localStorage is chosen for this SPA phase; production hardening
 * should prefer HttpOnly cookies with CSRF protection or short-lived access tokens.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_STORAGE_KEY));
  const [isInitializing, setIsInitializing] = useState(() =>
    Boolean(localStorage.getItem(TOKEN_STORAGE_KEY)),
  );
  const [sessionMessage, setSessionMessage] = useState('');

  const clearSession = useCallback((notice = '') => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setUser(null);
    if (notice) {
      setSessionMessage(notice);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSession('Your session has expired. Please log in again.');
    });

    return () => setUnauthorizedHandler(null);
  }, [clearSession]);

  useEffect(() => {
    let isMounted = true;

    const restoreSession = async () => {
      const storedToken = localStorage.getItem(TOKEN_STORAGE_KEY);
      if (!storedToken) {
        if (isMounted) setIsInitializing(false);
        return;
      }

      try {
        const data = await authService.getMe();
        if (isMounted) {
          setUser(data.user);
          setToken(storedToken);
        }
      } catch {
        if (isMounted) {
          clearSession('Your session could not be verified. Please log in again.');
        }
      } finally {
        if (isMounted) {
          setIsInitializing(false);
        }
      }
    };

    restoreSession();
    return () => {
      isMounted = false;
    };
  }, [clearSession]);

  const login = useCallback(async (credentials) => {
    const data = await authService.login(credentials);
    localStorage.setItem(TOKEN_STORAGE_KEY, data.token);
    setToken(data.token);
    setUser(data.user);
    setSessionMessage('');
    return data.user;
  }, []);

  const register = useCallback(async (payload) => authService.register(payload), []);

  const logout = useCallback(() => {
    clearSession('');
  }, [clearSession]);

  const clearSessionMessage = useCallback(() => {
    setSessionMessage('');
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: Boolean(user && token),
        isInitializing,
        sessionMessage,
        clearSessionMessage,
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
