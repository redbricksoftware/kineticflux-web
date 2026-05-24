import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePlatformQueueHealth } from '@/api/platform/usePlatformQueueHealth';
import { usePlatformQueueHealthEvents } from '@/api/platform/usePlatformQueueHealthEvents';
import { QueueDepthCard } from './QueueDepthCard';
import { LiveWorkersTable } from './LiveWorkersTable';
import { WedgedWorkerBanner } from './WedgedWorkerBanner';
import { WedgedWorkerDrawer } from './WedgedWorkerDrawer';
import { RecentFailuresStrip } from './RecentFailuresStrip';

export function PlatformQueueHealthPage() {
  const { t } = useTranslation('platform-queue-health');
  const { data, isLoading, isError } = usePlatformQueueHealth();
  const { connected } = usePlatformQueueHealthEvents();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const wedged = useMemo(() => data?.workers.filter((w) => w.state === 'wedged') ?? [], [data]);

  if (isLoading) return <div className="text-sm text-muted-fg">{t('loading')}</div>;
  if (isError || !data) return <div className="text-sm text-red-600">{t('loadError')}</div>;

  return (
    <div className="max-w-6xl space-y-6">
      <header className="flex items-baseline justify-between">
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        {!connected && (
          <span className="text-xs text-amber-700">{t('liveUpdatesPaused')}</span>
        )}
      </header>

      <WedgedWorkerBanner count={data.wedgedCount} onClick={() => setDrawerOpen(true)} />

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {data.queues.map((q) => (
          <QueueDepthCard key={q.name} queue={q} />
        ))}
      </section>

      <section>
        <h2 className="mb-2 text-base font-semibold">{t('workers.heading')}</h2>
        <LiveWorkersTable workers={data.workers} />
      </section>

      <RecentFailuresStrip failures={data.recentFailures} />

      <WedgedWorkerDrawer
        open={drawerOpen}
        wedged={wedged}
        onClose={() => setDrawerOpen(false)}
      />
    </div>
  );
}
