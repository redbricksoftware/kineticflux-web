import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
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
  const { t } = useTranslation('common');
  const orgId = useActiveOrgId();
  const has = useAuthStore((s) => s.hasPermission);
  const isRefreshing = useAuthStore((s) => s.isRefreshing);
  const allowed = permissions.some((p) => has(orgId, p));

  // While a shared refresh is in flight the decoded-token permissions are
  // momentarily empty; render a neutral loading state rather than flashing
  // NotAuthorized (and redirecting) before the refreshed claims arrive.
  if (!allowed && isRefreshing) {
    return (
      <div className="p-8 text-sm text-muted-fg" role="status">
        {t('status.loading')}
      </div>
    );
  }

  if (!allowed) return <NotAuthorizedPage />;
  return <>{children}</>;
}
