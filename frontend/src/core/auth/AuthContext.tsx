import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api, setUnauthorizedHandler } from '../api/httpClient';
import { env } from '../config/env';
import { decodePrincipalToken } from './jwt';
import { AuthContext, type AuthContextValue } from './context';
import {
  isPlatformAdminPrincipal,
  isSuperAdminPrincipal,
  principalHasPermission,
  type AuthPrincipal,
} from './types';

const TOKEN_STORAGE_KEY = 'employee_token';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(() => {
    const saved = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!saved) return null;
    if (!decodePrincipalToken(saved)) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      return null;
    }
    return saved;
  });

  const [principal, setPrincipal] = useState<AuthPrincipal | null>(() => {
    const saved = localStorage.getItem(TOKEN_STORAGE_KEY);
    return saved ? decodePrincipalToken(saved) : null;
  });

  const [isLoading, setIsLoading] = useState(false);

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem('dropdownOptions');
    sessionStorage.removeItem('employee_active_tab');
    setToken(null);
    setPrincipal(null);
    if (env.LOGOUT_REDIRECT_URL && env.LOGOUT_REDIRECT_URL !== '/') {
      window.location.href = env.LOGOUT_REDIRECT_URL;
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      setToken(null);
      setPrincipal(null);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  const refreshMe = useCallback(async () => {
    const currentToken = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!currentToken) return;
    const decoded = decodePrincipalToken(currentToken);
    if (!decoded) {
      logout();
      return;
    }
    // Platform admins without a tenant_id cannot call GET /auth/me (requires tenant principal)
    if (!decoded.tenant_id) {
      setPrincipal(decoded);
      return;
    }
    setIsLoading(true);
    try {
      const me = await api.get<Partial<AuthPrincipal>>('/auth/me', { token: currentToken });
      setPrincipal((prev) => ({
        ...decoded,
        ...(prev || {}),
        ...me,
        role_scopes: decoded.role_scopes,
        exp: decoded.exp,
      }));
    } catch {
      setPrincipal(decoded);
    } finally {
      setIsLoading(false);
    }
  }, [logout]);

  useEffect(() => {
    if (token) {
      // Refresh the server-side principal when the active token changes.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void refreshMe();
    }
  }, [token, refreshMe]);

  const login = useCallback((newToken: string) => {
    localStorage.setItem(TOKEN_STORAGE_KEY, newToken);
    const decoded = decodePrincipalToken(newToken);
    setToken(newToken);
    setPrincipal(decoded);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      token,
      principal,
      isLoading,
      isPlatformAdmin: isPlatformAdminPrincipal(principal),
      isSuperAdmin: isSuperAdminPrincipal(principal),
      isOrgAdmin: Boolean(principal?.is_org_admin || principal?.roles.includes('ORG_ADMIN')),
      hasPermission: (code: string) => principalHasPermission(principal, code),
      login,
      logout,
      refreshMe,
    }),
    [token, principal, isLoading, login, logout, refreshMe],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
