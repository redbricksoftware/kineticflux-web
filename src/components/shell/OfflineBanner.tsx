import { useTranslation } from 'react-i18next';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';

/**
 * RW-POLISH-web-5: global "you're offline" affordance. Deliberately dumb — it
 * only reflects `navigator.onLine` (via useOnlineStatus); it does not retry
 * anything or track which specific requests failed. The axios/network error
 * mapping (src/lib/httpError.ts, messageFor) already surfaces individual
 * request failures — this banner is a standing, ambient signal so the user
 * knows connectivity is the root cause BEFORE they hit a save/mutation error,
 * not a replacement for those per-action error messages.
 *
 * Auto-dismisses on reconnect: it renders nothing once useOnlineStatus flips
 * back to true (the 'online' browser event), no explicit dismiss action needed.
 */
export function OfflineBanner() {
  const { t } = useTranslation('common');
  const online = useOnlineStatus();

  if (online) return null;

  return (
    <div
      role="status"
      className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-center text-sm text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/40 dark:text-amber-200"
    >
      {t('offline.message')}
    </div>
  );
}
