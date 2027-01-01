import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { TimeRangeENUM } from '@kineticflux/shared-dto/enums/index';
import { useTopFlows } from '@/api/dashboard/useTopFlows';
import { EmptyMessage, WidgetError, Skeleton, WidgetCard } from '@/pages/HomePage/widgets/WidgetCard';

interface Props {
  orgId: string;
  range: TimeRangeENUM;
}

export function TopFlows({ orgId, range }: Props) {
  const { t, i18n } = useTranslation('common');
  const locale = i18n.language || undefined;
  const pctFmt = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const query = useTopFlows(orgId, range);
  const { data, isLoading } = query;
  const nav = useNavigate();

  return (
    <WidgetCard title={t('dashboard.topFlows.title')} subtitle={t('dashboard.topFlows.subtitle')}>
      {isLoading && (
        <div className="space-y-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      )}
      <WidgetError query={query} message={t('dashboard.topFlows.errorLoad')} />
      {data && data.length === 0 && <EmptyMessage>{t('dashboard.topFlows.empty')}</EmptyMessage>}
      {data && data.length > 0 && (
        <ul className="space-y-2">
          {data.map((row) => {
            const successPct = Math.max(0, Math.min(100, row.successPct));
            const failurePct = 100 - successPct;
            return (
              <li key={row.flowId}>
              {/* eslint-disable-next-line no-restricted-syntax -- full-width clickable row; no intent-button maps to a flex-col layout item in a flow list */}
              <button
                type="button"
                onClick={() => nav(`/logs?flowId=${encodeURIComponent(row.flowId)}`)}
                className="w-full cursor-pointer rounded px-2 py-1 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-medium text-fg">{row.flowName}</span>
                  <span className="shrink-0 text-muted-fg tabular-nums">
                    {t('dashboard.topFlows.runStats', { runs: row.totalRuns.toLocaleString(locale), pct: pctFmt.format(row.successPct) })}
                  </span>
                </div>
                <div
                  className="flex h-1.5 w-full overflow-hidden rounded bg-muted"
                  role="img"
                  aria-label={t('dashboard.topFlows.successFailureLabel', { successPct: pctFmt.format(successPct), failurePct: pctFmt.format(failurePct) })}
                >
                  <div className="h-full bg-green-500" style={{ width: `${successPct}%` }} />
                  <div className="h-full bg-red-500" style={{ width: `${failurePct}%` }} />
                </div>
              </button>
              </li>
            );
          })}
        </ul>
      )}
    </WidgetCard>
  );
}
