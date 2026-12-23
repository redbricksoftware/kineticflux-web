import { useLayoutEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { useAuthStore } from '@/auth/authStore';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { SavingRefusedContext } from '@/components/ui/saving-refused';
import { forgetRefusal, hasUnsavedWork, keepAfterRefusal, type KeptAfterRefusal } from '@/lib/unsavedWork';
import { NotAuthorizedPage } from '@/pages/NotAuthorizedPage/NotAuthorizedPage';

/**
 * When the permission is taken away while the page is open, the page stays as long as something on it
 * cannot be fetched again (`hasUnsavedWork`, web-924-05): not for another organization or person, and
 * not after a sign-out.
 */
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
  const userId = useAuthStore((s) => s.user?.userId);
  const allowed = permissions.some((p) => has(orgId, p));

  const [shownFor, setShownFor] = useState<string | null>(null);
  const forWhom = `${userId} ${orgId}`;
  if (allowed && shownFor !== forWhom) setShownFor(forWhom);
  const isOver = !allowed && shownFor === forWhom;
  useLayoutEffect(() => {
    if (!isOver) return;
    const page: KeptAfterRefusal = { isShown: () => true, retry: () => useAuthStore.getState().refreshAccessToken(), drop: () => setShownFor(null) };
    if (!hasUnsavedWork()) return page.drop();
    keepAfterRefusal(page);
    return () => forgetRefusal(page);
  }, [isOver]);

  // While a shared refresh is in flight the decoded-token permissions are
  // momentarily empty; render a neutral loading state rather than flashing
  // NotAuthorized (and redirecting) before the refreshed claims arrive.
  if (!allowed && !isOver && isRefreshing) {
    return (
      <div className="p-8 text-sm text-muted-fg" role="status">
        {t('status.loading')}
      </div>
    );
  }

  if (!allowed && !isOver) return <NotAuthorizedPage />;
  return <SavingRefusedContext.Provider value={isOver}>{children}</SavingRefusedContext.Provider>;
}
