import { ReactNode } from 'react';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useAuthStore } from '@/auth/authStore';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { NotAuthorizedPage } from '@/pages/NotAuthorizedPage/NotAuthorizedPage';

export function RequirePermission({
  permissions,
  children,
}: {
  permissions: PermissionENUM[];
  children: ReactNode;
}) {
  const orgId = useActiveOrgId();
  const has = useAuthStore((s) => s.hasPermission);
  const allowed = permissions.some((p) => has(orgId, p));
  if (!allowed) return <NotAuthorizedPage />;
  return <>{children}</>;
}
