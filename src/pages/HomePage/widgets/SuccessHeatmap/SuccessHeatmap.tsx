import { useMemo } from 'react';
import type { SuccessHeatmapCellDTO } from '@kineticflux/shared-dto/dist/dashboard/successHeatmap.dto';
import { useSuccessHeatmap } from '@/api/dashboard/useSuccessHeatmap';
import { EmptyMessage, ErrorBanner, Skeleton, WidgetCard } from '@/pages/HomePage/widgets/WidgetCard';
import { cn } from '@/lib/utils';

interface Props {
  orgId: string;
}

const WINDOW_DAYS = 30;

/** ISO YYYY-MM-DD for the given Date, in UTC — matches the svc bucket format. */
function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function buildAxis(now: Date): { iso: string; date: Date }[] {
  const out: { iso: string; date: Date }[] = [];
  // Today's UTC midnight as the anchor; walk backward WINDOW_DAYS-1 days.
  const anchor = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  for (let i = WINDOW_DAYS - 1; i >= 0; i--) {
    const d = new Date(anchor.getTime() - i * 24 * 60 * 60 * 1000);
    out.push({ iso: isoDay(d), date: d });
  }
  return out;
}

function cellColor(successPct: number): string {
  if (successPct > 95) return 'bg-green-500';
  if (successPct >= 50) return 'bg-amber-500';
  return 'bg-red-500';
}

const DAY_LABEL_FMT = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
const TOOLTIP_FMT = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/**
 * Execution-success heatmap — fixed 30-day × per-flow grid.
 *
 * Y axis = flow names (max 12, ordered by total volume in the 30d window).
 * X axis = the last 30 calendar days (UTC), oldest on the left. Cell color:
 * red <50%, amber 50–95%, green >95%. Empty cells (no runs that day) are
 * rendered muted.
 *
 * The page-level time-range selector is intentionally not wired here — this
 * widget always shows the last 30 days. Overrides spec §5.8 which originally
 * specified a 24h × hour-of-day grid.
 */
export function SuccessHeatmap({ orgId }: Props) {
  const { data, isLoading, isError, refetch } = useSuccessHeatmap(orgId);

  const axis = useMemo(() => buildAxis(new Date()), []);

  const cellLookup = useMemo(() => {
    const m = new Map<string, SuccessHeatmapCellDTO>();
    if (!data) return m;
    for (const c of data.cells) m.set(`${c.flowId}:${c.bucket}`, c);
    return m;
  }, [data]);

  return (
    <WidgetCard
      title="Execution heatmap"
      headerExtra={
        <span className="text-[10px] uppercase tracking-wide text-muted-fg" title="Heatmap window is fixed at 30 days regardless of the page time-range selector.">
          Fixed 30d
        </span>
      }
    >
      {isLoading && <Skeleton className="h-48 w-full" />}
      {isError && <ErrorBanner onRetry={() => void refetch()} message="Couldn't load heatmap." />}
      {!isLoading && !isError && data && data.flowIds.length === 0 && <EmptyMessage>No flow activity in the last 30 days.</EmptyMessage>}
      {!isLoading && !isError && data && data.flowIds.length > 0 && (
        <div className="overflow-x-auto">
          <div className="inline-block min-w-full">
            {/* Header row — day labels every 5 days */}
            <div
              className="mb-1 grid items-end gap-px text-[9px] text-muted-fg"
              style={{ gridTemplateColumns: `minmax(96px, 160px) repeat(${WINDOW_DAYS}, minmax(0, 1fr))` }}
            >
              <span />
              {axis.map((a, i) => (
                <span key={a.iso} className="truncate text-center tabular-nums">
                  {i % 5 === 0 ? DAY_LABEL_FMT.format(a.date) : ''}
                </span>
              ))}
            </div>
            {/* Body rows */}
            <div className="max-h-[260px] space-y-px overflow-y-auto">
              {data.flowIds.map((flowId) => {
                const name = data.flowNames[flowId] ?? flowId;
                return (
                  <div
                    key={flowId}
                    className="grid items-center gap-px"
                    style={{ gridTemplateColumns: `minmax(96px, 160px) repeat(${WINDOW_DAYS}, minmax(0, 1fr))` }}
                  >
                    <span className="truncate pr-2 text-xs text-fg" title={name}>
                      {name}
                    </span>
                    {axis.map((a) => {
                      const cell = cellLookup.get(`${flowId}:${a.iso}`);
                      const dateLabel = TOOLTIP_FMT.format(a.date);
                      if (!cell) {
                        const tooltip = `${name}, ${dateLabel} — no runs`;
                        return <div key={a.iso} className="h-4 rounded-sm bg-muted/40" aria-label={tooltip} title={tooltip} />;
                      }
                      const tooltip = `${name}, ${dateLabel}, ${cell.successPct.toFixed(1)}% success, ${cell.totalRuns.toLocaleString()} runs`;
                      return <div key={a.iso} className={cn('h-4 rounded-sm', cellColor(cell.successPct))} title={tooltip} aria-label={tooltip} />;
                    })}
                  </div>
                );
              })}
            </div>
            {/* Legend */}
            <div className="mt-3 flex items-center gap-3 text-[10px] text-muted-fg">
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-green-500" /> &gt;95%</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-amber-500" /> 50–95%</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-red-500" /> &lt;50%</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-muted/40" /> no runs</span>
            </div>
          </div>
        </div>
      )}
    </WidgetCard>
  );
}
