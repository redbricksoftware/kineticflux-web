import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { TimeRangeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import type { ThroughputBucketDTO } from '@kineticflux/shared-dto/dist/dashboard/dashboardThroughput.dto';
import { useDashboardThroughput } from '@/api/dashboard/useDashboardThroughput';
import { EmptyMessage, ErrorBanner, Skeleton, WidgetCard } from '@/pages/HomePage/widgets/WidgetCard';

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

  const chartData = useMemo(
    () => data?.buckets.map((b: ThroughputBucketDTO) => ({ ...b, label: formatBucketLabel(b.bucketStart, range) })) ?? [],
    [data, range],
  );

  return (
    <WidgetCard title={t('dashboard.throughput.title')}>
      <div className="h-48">
        {isLoading && <Skeleton className="h-full w-full" />}
        {isError && <ErrorBanner onRetry={() => void refetch()} message={t('dashboard.throughput.errorLoad')} />}
        {!isLoading && !isError && data && !hasTraffic && <EmptyMessage>{t('dashboard.throughput.empty')}</EmptyMessage>}
        {!isLoading && !isError && data && hasTraffic && (
          <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 100, height: 192 }}>
            <AreaChart data={chartData}>
              <defs>
                <linearGradient id="ok" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#16a34a" stopOpacity={0.6} />
                  <stop offset="95%" stopColor="#16a34a" stopOpacity={0.05} />
                </linearGradient>
                <linearGradient id="err" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#dc2626" stopOpacity={0.6} />
                  <stop offset="95%" stopColor="#dc2626" stopOpacity={0.05} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip cursor={{ opacity: 0.1 }} />
              <Area type="monotone" dataKey="successCount" stackId="1" stroke="#16a34a" fill="url(#ok)" name={t('dashboard.throughput.successSeries')} />
              <Area type="monotone" dataKey="errorCount" stackId="1" stroke="#dc2626" fill="url(#err)" name={t('dashboard.throughput.errorSeries')} />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </WidgetCard>
  );
}
