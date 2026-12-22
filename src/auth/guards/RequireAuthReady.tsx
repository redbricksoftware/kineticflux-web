import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/auth/authStore';

/**
 * Defense-in-depth mount gate for pages that embed a vendor UI library with
 * its OWN HTTP client (token-svc-ui, eval-svc-ui) — or otherwise read the
 * access token directly outside the main app's self-healing axios
 * interceptor (src/api/client.ts, which retries once on 401 after a
 * refresh). Those vendor clients read the token and do not retry on 401, so
 * a hook firing before the very first token has settled, or while a shared
 * refresh is in flight, can surface a spurious 401 instead of quietly
 * waiting (see FOLLOWUPS.md FU-2 / ADMIN-EMBED-1).
 *
 * RequirePermission already renders a loading state while
 * `isRefreshing && !allowed`, but that check is short-circuited whenever the
 * caller's stale-but-still-valid permissions already pass — exactly the
 * near-token-expiry-refresh window this gate additionally closes by keying
 * on `isRefreshing` unconditionally. Nest INSIDE the route's
 * RequirePermission (which still owns the authorization decision); this
 * only delays mounting `children`. Once they are mounted they stay through every
 * later refresh, with what is typed in them (web-008-01): the vendor clients ask
 * getFreshAccessToken() for each request, which waits for the refresh if need be.
 */
export function RequireAuthReady({ children }: { children: ReactNode }) {
  const { t } = useTranslation('common');
  const accessToken = useAuthStore((s) => s.accessToken);
  const isRefreshing = useAuthStore((s) => s.isRefreshing);

  const [mounted, setMounted] = useState(false);
  const ready = accessToken !== null && (mounted || !isRefreshing);
  if (ready !== mounted) setMounted(ready);

  if (!ready) {
    return (
      <div className="p-8 text-sm text-muted-fg" role="status">
        {t('status.loading')}
      </div>
    );
  }

  return <>{children}</>;
}
