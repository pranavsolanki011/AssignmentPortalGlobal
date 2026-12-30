import type { AuthPrincipal } from './types';

function decodePayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const jsonPayload = decodeURIComponent(
      atob(padded)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join(''),
    );
    return JSON.parse(jsonPayload) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function isTokenExpired(exp?: number): boolean {
  if (!exp) return false;
  return exp * 1000 < Date.now();
}

export function decodePrincipalToken(token: string): AuthPrincipal | null {
  const payload = decodePayload(token);
  if (!payload) return null;

  const userId = String(payload.user_id || payload.sub || '');
  if (!userId) return null;

  const exp = typeof payload.exp === 'number' ? payload.exp : undefined;
  if (isTokenExpired(exp)) return null;

  const rawRoles = Array.isArray(payload.roles) ? payload.roles.map(String) : [];
  const rawPerms = Array.isArray(payload.permissions) ? payload.permissions.map(String) : [];
  const rawScopes = Array.isArray(payload.role_scopes) ? payload.role_scopes : [];

  return {
    user_id: userId,
    email: String(payload.email || ''),
    full_name: String(payload.full_name || payload.email || ''),
    platform_role: (payload.platform_role as AuthPrincipal['platform_role']) || 'NONE',
    tenant_id: typeof payload.tenant_id === 'string' ? payload.tenant_id : null,
    membership_id: typeof payload.membership_id === 'string' ? payload.membership_id : null,
    employee_id: typeof payload.employee_id === 'string' ? payload.employee_id : null,
    is_org_admin: Boolean(payload.is_org_admin),
    roles: rawRoles,
    permissions: rawPerms,
    role_scopes: rawScopes.filter(
      (item): item is AuthPrincipal['role_scopes'][number] =>
        typeof item === 'object' && item !== null && 'role_code' in item && 'scope_type' in item,
    ),
    exp,
  };
}
