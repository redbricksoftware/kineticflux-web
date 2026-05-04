import { ReactNode } from 'react';
import { useParams } from 'react-router';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useAuthStore } from '@/auth/authStore';
import { NotAuthorizedPage } from '@/pages/NotAuthorizedPage/NotAuthorizedPage';

export function RequirePermission({
  permissions,
  children,
}: {
  permissions: PermissionENUM[];
  children: ReactNode;
}) {
  const params = useParams();
  const orgId = (params.orgId as string | undefined) ?? null;
  const has = useAuthStore((s) => s.hasPermission);
  const allowed = permissions.some((p) => has(orgId, p));
  if (!allowed) return <NotAuthorizedPage />;
  return <>{children}</>;
}
