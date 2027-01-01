import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { SuccessHeatmapCellDTO } from '@kineticflux/shared-dto/dashboard/successHeatmap.dto';
import { useSuccessHeatmap } from '@/api/dashboard/useSuccessHeatmap';
import { EmptyMessage, WidgetError, Skeleton, WidgetCard } from '@/pages/HomePage/widgets/WidgetCard';
import { cn } from '@/lib/utils';

interface Props {
  orgId: string;
}

const WINDOW_DAYS = 30;

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function buildAxis(now: Date): { iso: string; date: Date }[] {
  const out: { iso: string; date: Date }[] = [];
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

export function SuccessHeatmap({ orgId }: Props) {
  const { t, i18n } = useTranslation('common');
  const query = useSuccessHeatmap(orgId);
  const { data, isLoading } = query;

  const axis = useMemo(() => buildAxis(new Date()), []);
  const dayLabelFmt = useMemo(
    () => new Intl.DateTimeFormat(i18n.language, { month: 'short', day: 'numeric', timeZone: 'UTC' }),
    [i18n.language],
  );
  const tooltipFmt = useMemo(
    () => new Intl.DateTimeFormat(i18n.language, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }),
    [i18n.language],
  );

  const cellLookup = useMemo(() => {
    const m = new Map<string, SuccessHeatmapCellDTO>();
    if (!data) return m;
    for (const c of data.cells) m.set(`${c.flowId}:${c.bucket}`, c);
    return m;
  }, [data]);

  return (
    <WidgetCard
      title={t('dashboard.heatmap.title')}
      subtitle={t('dashboard.heatmap.subtitle')}
      headerExtra={
        <span
          className="text-[10px] uppercase tracking-wide text-muted-fg"
          title={t('dashboard.heatmap.fixedWindowTitle')}
        >
          {t('dashboard.heatmap.fixedWindow')}
        </span>
      }
    >
      {isLoading && <Skeleton className="h-48 w-full" />}
      <WidgetError query={query} message={t('dashboard.heatmap.errorLoad')} />
      {data && data.flowIds.length === 0 && <EmptyMessage>{t('dashboard.heatmap.empty')}</EmptyMessage>}
      {data && data.flowIds.length > 0 && (
        <div className="overflow-x-auto">
          <div className="inline-block min-w-full">
            <div
              className="mb-1 grid items-end gap-px text-[9px] text-muted-fg"
              style={{ gridTemplateColumns: `minmax(96px, 160px) repeat(${WINDOW_DAYS}, minmax(0, 1fr))` }}
            >
              <span />
              {axis.map((a, i) => (
                <span key={a.iso} className="truncate text-center tabular-nums">
                  {i % 5 === 0 ? dayLabelFmt.format(a.date) : ''}
                </span>
              ))}
            </div>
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
                      const dateLabel = tooltipFmt.format(a.date);
                      if (!cell) {
                        const tooltip = t('dashboard.heatmap.tooltip.noRuns', { name, date: dateLabel });
                        return <div key={a.iso} className="h-4 rounded-sm bg-muted/40" aria-label={tooltip} title={tooltip} />;
                      }
                      const tooltip = t('dashboard.heatmap.tooltip.cell', {
                        name,
                        date: dateLabel,
                        pct: new Intl.NumberFormat(i18n.language || undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(cell.successPct),
                        runs: cell.totalRuns.toLocaleString(i18n.language || undefined),
                      });
                      return <div key={a.iso} className={cn('h-4 rounded-sm', cellColor(cell.successPct))} title={tooltip} aria-label={tooltip} />;
                    })}
                  </div>
                );
              })}
            </div>
            <div className="mt-3 flex items-center gap-3 text-[10px] text-muted-fg">
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-green-500" /> &gt;95%</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-amber-500" /> {t('dashboard.heatmap.legend.5095')}</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-red-500" /> &lt;50%</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-muted/40" /> {t('dashboard.heatmap.legend.noRuns')}</span>
            </div>
          </div>
        </div>
      )}
    </WidgetCard>
  );
}
