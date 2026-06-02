import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useImpersonationCurrent } from '@/api/platform/useImpersonationCurrent';
import { useEndImpersonation } from '@/api/platform/useEndImpersonation';
import { getCachedElevationReason, subscribeElevationCache, clearCachedElevationReason } from '@/auth/impersonation/elevationCache';
import { SecondaryButton } from '@/components/ui';

export function ImpersonationBanner() {
  const { t } = useTranslation('platform');
  const { data } = useImpersonationCurrent();
  const end = useEndImpersonation();
  const [now, setNow] = useState(() => Date.now());
  const [, forceTick] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => subscribeElevationCache(() => forceTick((v) => v + 1)), []);

  // The /impersonation/current endpoint returns `{ session: null }` when there
  // is no active impersonation, so `data` is truthy but `data.session` is null.
  // Guard the nested field, not just `data`, or the reads below null-deref.
  if (!data?.session) return null;

  const expiresAt = new Date(data.session.expiresAt).getTime();
  const remainingMs = Math.max(0, expiresAt - now);
  const remainingMin = Math.floor(remainingMs / 60_000);
  const colorBand = remainingMs < 30_000 ? 'bg-amber-200' : remainingMs < 5 * 60_000 ? 'bg-amber-100' : 'bg-amber-50';
  const cachedElev = getCachedElevationReason();

  async function onEnd() {
    await end.mutateAsync();
    clearCachedElevationReason();
    // After ending, force a hard nav to /home so the SPA drops out of the
    // target-org URL space (if any) and useActiveOrgId resolves back to the
    // admin's own primary org. Bug #32.
    window.location.assign('/home');
  }

  return (
    <div role="banner" className={`${colorBand} border-b border-amber-300 px-4 py-2 text-sm flex items-center gap-4`}>
      <span className="font-medium">
        ⚠ {t('impersonation.banner.label', { name: data.targetUser.name, email: data.targetUser.emailOrUserName, org: data.targetOrg.name })}
      </span>
      <span className="text-amber-900/80 truncate">{t('impersonation.banner.reason', { reason: data.session.reason })}</span>
      <span className="ml-auto whitespace-nowrap">{t('impersonation.banner.remaining', { minutes: remainingMin })}</span>
      <SecondaryButton
        type="button"
        onClick={onEnd}
        className="border-amber-700 text-amber-900"
      >
        {t('impersonation.banner.endNow')}
      </SecondaryButton>
      {cachedElev && (
        <div className="basis-full text-xs text-amber-900/70 italic">
          {t('impersonation.banner.elevationActive', {
            seconds: Math.max(0, Math.ceil((cachedElev.expiresAt - now) / 1000)),
            name: data.targetUser.name,
            reason: cachedElev.reason,
          })}
        </div>
      )}
      {remainingMs > 0 && remainingMs < 30_000 && (
        <div className="basis-full text-xs text-amber-900">{t('impersonation.banner.endingSoon')}</div>
      )}
    </div>
  );
}
