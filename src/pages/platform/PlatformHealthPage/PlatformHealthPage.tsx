import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/auth/authStore';
import { usePlatformHealth } from '@/api/platform/usePlatformHealth';
import { usePlatformHealthEvents } from '@/api/platform/usePlatformHealthEvents';
import { EntityGrid } from './EntityGrid';
import { TransitionList } from './TransitionList';
import { PageHeader, LoadingState, Banner } from '@/components/ui';
import { LoadFailed, RefreshFailed } from '../queryStates';

export function PlatformHealthPage() {
  const { t } = useTranslation('platform');
  const query = usePlatformHealth();
  const { data, isLoading } = query;
  const { connected } = usePlatformHealthEvents();
  const dbUnavailable = useAuthStore((s) => s.dbUnavailable);

  // Render the banner whenever the backing store is unreachable. Avoid the
  // bare 'loadError' surface in that case — we have a structured reason and
  // the SSE stream may still be flowing.
  if (isLoading && !dbUnavailable) {
    return <LoadingState label={t('common.loading')} />;
  }
  if (!data && !dbUnavailable) {
    return <LoadFailed query={query} title={t('health.loadError')} />;
  }

  return (
    <div className="max-w-5xl space-y-8">
      <PageHeader
        title={t('health.title')}
        actions={
          !connected ? (
            <span className="text-xs text-amber-700 dark:text-amber-400">{t('health.liveUpdatesPaused')}</span>
          ) : undefined
        }
      />
      {dbUnavailable ? (
        <Banner intent="warning" role="status">
          {t('health.dbUnavailable')}
        </Banner>
      ) : (
        <RefreshFailed query={query} />
      )}
      {data && (
        <>
          <EntityGrid entities={data.entities} />
          <section>
            <h2 className="mb-2 text-lg font-semibold">{t('health.recentTransitions')}</h2>
            <TransitionList transitions={data.recentTransitions} />
          </section>
        </>
      )}
    </div>
  );
}
