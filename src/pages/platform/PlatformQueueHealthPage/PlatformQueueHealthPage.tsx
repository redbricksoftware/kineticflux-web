import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePlatformQueueHealth } from '@/api/platform/usePlatformQueueHealth';
import { usePlatformQueueHealthEvents } from '@/api/platform/usePlatformQueueHealthEvents';
import { QueueDepthCard } from './QueueDepthCard';
import { LiveWorkersTable } from './LiveWorkersTable';
import { WedgedWorkerBanner } from './WedgedWorkerBanner';
import { WedgedWorkerDrawer } from './WedgedWorkerDrawer';
import { RecentFailuresStrip } from './RecentFailuresStrip';
import { PageHeader, LoadingState } from '@/components/ui';
import { LoadFailed, RefreshFailed } from '../queryStates';

export function PlatformQueueHealthPage() {
  const { t } = useTranslation('platform-queue-health');
  const query = usePlatformQueueHealth();
  const { data, isLoading } = query;
  const { connected } = usePlatformQueueHealthEvents();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const wedged = useMemo(() => data?.workers.filter((w) => w.state === 'wedged') ?? [], [data]);
  const bannerRef = useRef<HTMLButtonElement>(null);

  if (isLoading) return <LoadingState label={t('loading')} />;
  if (!data) return <LoadFailed query={query} title={t('loadError')} />;

  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader
        title={t('title')}
        actions={
          !connected ? (
            <span className="text-xs text-amber-700 dark:text-amber-400">{t('liveUpdatesPaused')}</span>
          ) : undefined
        }
      />
      <RefreshFailed query={query} />

      <WedgedWorkerBanner count={data.wedgedCount} onClick={() => setDrawerOpen(true)} triggerRef={bannerRef} />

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
        triggerRef={bannerRef}
      />
    </div>
  );
}
