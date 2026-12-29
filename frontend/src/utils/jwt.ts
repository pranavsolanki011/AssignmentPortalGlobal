import { decodePrincipalToken } from '../core/auth/jwt';
import type { DecodedToken } from '../types';

export function decodeToken(token: string): DecodedToken | null {
  const principal = decodePrincipalToken(token);
  if (!principal) return null;
  return {
    ...principal,
    id: principal.user_id,
    username: principal.full_name || principal.email,
    role: principal.roles[0] || principal.platform_role || 'employee',
  };
}
