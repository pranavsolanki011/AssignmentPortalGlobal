import type { PlatformRoleType, ScopeType } from '../enums';

export interface RoleScopeClaim {
  role_code: string;
  scope_type: ScopeType;
  department_id: string | null;
  programme_id: string | null;
  project_id: string | null;
}

export interface AuthPrincipal {
  user_id: string;
  email: string;
  full_name: string;
  platform_role: PlatformRoleType;
  tenant_id: string | null;
  membership_id: string | null;
  employee_id: string | null;
  is_org_admin: boolean;
  roles: string[];
  permissions: string[];
  role_scopes: RoleScopeClaim[];
  exp?: number;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
  user: AuthPrincipal;
}

export function isPlatformAdminPrincipal(principal: AuthPrincipal | null | undefined): boolean {
  return (
    principal?.platform_role === 'SUPER_ADMIN' ||
    principal?.platform_role === 'PLATFORM_SUPPORT'
  );
}

export function isSuperAdminPrincipal(principal: AuthPrincipal | null | undefined): boolean {
  return principal?.platform_role === 'SUPER_ADMIN';
}

export function principalHasPermission(
  principal: AuthPrincipal | null | undefined,
  permissionCode: string,
): boolean {
  if (!principal) return false;
  if (
    isPlatformAdminPrincipal(principal) ||
    principal.is_org_admin ||
    principal.roles.includes('ORG_ADMIN')
  ) {
    return true;
  }
  return principal.permissions.includes(permissionCode);
}
