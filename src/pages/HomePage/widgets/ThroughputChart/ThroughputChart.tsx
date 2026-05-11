import { useMemo } from 'react';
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

/**
 * Stacked area throughput chart — success (green) over error (red).
 * Spec §5.A widget 2.
 */
export function ThroughputChart({ orgId, range }: Props) {
  const { data, isLoading, isError, refetch } = useDashboardThroughput(orgId, range);
  // Buckets are zero-filled server-side, so length > 0 even with no traffic.
  // Detect "no traffic" by checking that every bucket is empty.
  const hasTraffic = !!data && data.buckets.some((b) => b.successCount > 0 || b.errorCount > 0);

  // Memoize so a parent re-render with identical data doesn't hand Recharts a
  // new array reference — that resets the entrance animation mid-sweep.
  const chartData = useMemo(
    () => data?.buckets.map((b: ThroughputBucketDTO) => ({ ...b, label: formatBucketLabel(b.bucketStart, range) })) ?? [],
    [data, range],
  );

  return (
    <WidgetCard title="Event throughput">
      <div className="h-48">
        {isLoading && <Skeleton className="h-full w-full" />}
        {isError && <ErrorBanner onRetry={() => void refetch()} message="Couldn't load throughput." />}
        {!isLoading && !isError && data && !hasTraffic && <EmptyMessage>No traffic in this window.</EmptyMessage>}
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
              <Area type="monotone" dataKey="successCount" stackId="1" stroke="#16a34a" fill="url(#ok)" name="Success" />
              <Area type="monotone" dataKey="errorCount" stackId="1" stroke="#dc2626" fill="url(#err)" name="Error" />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </WidgetCard>
  );
}
