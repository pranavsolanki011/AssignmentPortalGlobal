import React from 'react';
import type { PlatformRoleType } from '../enums';
import { useAuth } from './useAuth';

export const Can: React.FC<{
  permission: string;
  fallback?: React.ReactNode;
  children: React.ReactNode;
}> = ({ permission, fallback = null, children }) => {
  const { hasPermission } = useAuth();
  return hasPermission(permission) ? <>{children}</> : <>{fallback}</>;
};

export const RequirePlatformRole: React.FC<{
  roles: PlatformRoleType[];
  fallback?: React.ReactNode;
  children: React.ReactNode;
}> = ({ roles, fallback = null, children }) => {
  const { principal } = useAuth();
  if (!principal || !roles.includes(principal.platform_role)) {
    return <>{fallback}</>;
  }
  return <>{children}</>;
};

export const RequireTenant: React.FC<{
  fallback?: React.ReactNode;
  children: React.ReactNode;
}> = ({ fallback = null, children }) => {
  const { principal } = useAuth();
  return principal?.tenant_id ? <>{children}</> : <>{fallback}</>;
};
