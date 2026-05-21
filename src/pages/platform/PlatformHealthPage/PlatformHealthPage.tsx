import { useTranslation } from 'react-i18next';
import { usePlatformHealth } from '@/api/platform/usePlatformHealth';
import { usePlatformHealthEvents } from '@/api/platform/usePlatformHealthEvents';
import { EntityGrid } from './EntityGrid';
import { TransitionList } from './TransitionList';

export function PlatformHealthPage() {
  const { t } = useTranslation('platform');
  const { data, isLoading, isError } = usePlatformHealth();
  const { connected } = usePlatformHealthEvents();

  if (isLoading) {
    return <div className="text-sm text-muted-fg">{t('common.loading')}</div>;
  }
  if (isError || !data) {
    return <div className="text-sm text-red-600">{t('health.loadError')}</div>;
  }

  return (
    <div className="max-w-5xl space-y-8">
      <header className="flex items-baseline justify-between">
        <h1 className="text-2xl font-semibold">{t('health.title')}</h1>
        {!connected && (
          <span className="text-xs text-amber-700">{t('health.liveUpdatesPaused')}</span>
        )}
      </header>
      <EntityGrid entities={data.entities} />
      <section>
        <h2 className="mb-2 text-lg font-semibold">{t('health.recentTransitions')}</h2>
        <TransitionList transitions={data.recentTransitions} />
      </section>
    </div>
  );
}
