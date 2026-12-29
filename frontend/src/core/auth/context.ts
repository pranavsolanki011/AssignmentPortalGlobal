import { createContext } from 'react';
import type { AuthPrincipal } from './types';

export interface AuthContextValue {
  token: string | null;
  principal: AuthPrincipal | null;
  isLoading: boolean;
  isPlatformAdmin: boolean;
  isSuperAdmin: boolean;
  isOrgAdmin: boolean;
  hasPermission: (code: string) => boolean;
  login: (newToken: string) => void;
  logout: () => void;
  refreshMe: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
