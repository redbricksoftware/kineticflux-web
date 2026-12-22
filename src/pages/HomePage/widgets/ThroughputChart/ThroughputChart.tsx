import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Chart } from '@tanstack/charts/react';
import { TimeRangeENUM } from '@kineticflux/shared-dto/enums/index';
import { useDashboardThroughput } from '@/api/dashboard/useDashboardThroughput';
import { EmptyMessage, ErrorBanner, Skeleton, WidgetCard } from '@/pages/HomePage/widgets/WidgetCard';
import { buildThroughputDefinition } from './throughputDefinition';

interface Props {
  orgId: string;
  range: TimeRangeENUM;
}

function formatBucketLabel(iso: string, range: TimeRangeENUM): string {
  const d = new Date(iso);
  if (range === TimeRangeENUM.LAST_1H) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (range === TimeRangeENUM.LAST_24H) return d.toLocaleTimeString([], { hour: '2-digit' });
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function ThroughputChart({ orgId, range }: Props) {
  const { t } = useTranslation('common');
  const { data, isLoading, isError, refetch } = useDashboardThroughput(orgId, range);
  const hasTraffic = !!data && data.buckets.some((b) => b.successCount > 0 || b.errorCount > 0);

  const definition = useMemo(
    () =>
      buildThroughputDefinition({
        buckets: data?.buckets ?? [],
        labels: { success: t('dashboard.throughput.successSeries'), error: t('dashboard.throughput.errorSeries') },
        formatBucket: (iso) => formatBucketLabel(iso, range),
      }),
    [data, range, t],
  );

  return (
    <WidgetCard title={t('dashboard.throughput.title')}>
      <div className="h-48">
        {isLoading && <Skeleton className="h-full w-full" />}
        {isError && <ErrorBanner onRetry={() => void refetch()} message={t('dashboard.throughput.errorLoad')} />}
        {!isLoading && !isError && data && !hasTraffic && <EmptyMessage>{t('dashboard.throughput.empty')}</EmptyMessage>}
        {!isLoading && !isError && data && hasTraffic && (
          <Chart definition={definition} height={192} ariaLabel={t('dashboard.throughput.title')} />
        )}
      </div>
    </WidgetCard>
  );
}
