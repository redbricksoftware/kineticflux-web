import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePlatformQueueHealth } from '@/api/platform/usePlatformQueueHealth';
import { usePlatformQueueHealthEvents } from '@/api/platform/usePlatformQueueHealthEvents';
import { QueueDepthCard } from './QueueDepthCard';
import { LiveWorkersTable } from './LiveWorkersTable';
import { WedgedWorkerBanner } from './WedgedWorkerBanner';
import { WedgedWorkerDrawer } from './WedgedWorkerDrawer';
import { RecentFailuresStrip } from './RecentFailuresStrip';
import { Banner, PageHeader, LoadingState, LoadFailed, RefreshFailed } from '@/components/ui';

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

  // Empty or zero parts that could not be read must not pass for a quiet system.
  const unread = <Banner intent="warning">{t('unavailable')}</Banner>;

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

      {data.unavailable?.queues ? (
        <section aria-label={t('depth.heading')}>{unread}</section>
      ) : (
        <section aria-label={t('depth.heading')} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {data.queues.map((q) => (
            <QueueDepthCard key={q.name} queue={q} />
          ))}
        </section>
      )}

      <section>
        <h2 className="mb-2 text-base font-semibold">{t('workers.heading')}</h2>
        {data.unavailable?.workers ? unread : <LiveWorkersTable workers={data.workers} />}
      </section>

      <RecentFailuresStrip failures={data.recentFailures} unread={data.unavailable?.recentFailures ? unread : undefined} />

      <WedgedWorkerDrawer
        open={drawerOpen}
        wedged={wedged}
        onClose={() => setDrawerOpen(false)}
        triggerRef={bannerRef}
      />
    </div>
  );
}
