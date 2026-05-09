import { useNavigate } from 'react-router';
import { TimeRangeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useTopFlows } from '@/api/dashboard/useTopFlows';
import { EmptyMessage, ErrorBanner, Skeleton, WidgetCard } from '@/pages/HomePage/widgets/WidgetCard';
import { cn } from '@/lib/utils';

interface Props {
  orgId: string;
  range: TimeRangeENUM;
}

/**
 * Horizontal-bar list of the top flows by volume — spec §5.A widget 6.
 * Click row → /logs?flowId=<flowId>.
 */
export function TopFlows({ orgId, range }: Props) {
  const { data, isLoading, isError, refetch } = useTopFlows(orgId, range);
  const nav = useNavigate();

  const max = data ? Math.max(...data.map((r) => r.totalRuns), 1) : 1;

  return (
    <WidgetCard title="Top flows">
      {isLoading && (
        <div className="space-y-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      )}
      {isError && <ErrorBanner onRetry={() => void refetch()} message="Couldn't load top flows." />}
      {!isLoading && !isError && data && data.length === 0 && <EmptyMessage>No flow activity in this window.</EmptyMessage>}
      {!isLoading && !isError && data && data.length > 0 && (
        <ul className="space-y-2">
          {data.map((row) => {
            const widthPct = (row.totalRuns / max) * 100;
            const successColor = row.successPct >= 99 ? 'bg-green-500' : row.successPct >= 95 ? 'bg-amber-500' : 'bg-red-500';
            return (
              <li
                key={row.flowId}
                onClick={() => nav(`/logs?flowId=${encodeURIComponent(row.flowId)}`)}
                className="cursor-pointer rounded px-2 py-1 transition-colors hover:bg-muted"
              >
                <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-medium text-fg">{row.flowName}</span>
                  <span className="shrink-0 text-muted-fg tabular-nums">
                    {row.totalRuns.toLocaleString()} runs · {row.successPct.toFixed(1)}%
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded bg-muted">
                  <div className={cn('h-full rounded', successColor)} style={{ width: `${widthPct}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </WidgetCard>
  );
}
