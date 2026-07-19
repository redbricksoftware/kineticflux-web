import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { FlowRun } from '@kineticflux/shared-dto/runs/flowRun.entity';
import { fetchRunChain } from '@/api/runs';
import { STATUS_KEY, STATUS_DOT_CLASS } from '@/components/runs/statusLabels';
import { formatRelativeTime } from '@/lib/format/relativeTime';
import { formatDate } from '@/i18n/formatters';
import { cn } from '@/lib/utils';

export interface RunChainStripProps {
  orgId: string;
  run: FlowRun;
}

/**
 * Horizontal strip of every run in this run's manual-rerun chain, oldest to
 * newest (spec 2026-07-18-rerun-ux D4/D7). Hidden entirely for chainless
 * runs (the chain fetch resolves to a single entry).
 *
 * Fetches unconditionally — the chain root's OWN detail read carries no
 * parentFlowRunId/rootFlowRunId (it's the start of the chain, not a link in
 * one), so gating the fetch on those markers meant the strip never rendered
 * on the root run's own inspect page, only on its reruns. `/chain` is a
 * single cheap indexed query, so there's no cost to always asking.
 */
export function RunChainStrip({ orgId, run }: RunChainStripProps) {
  const { t } = useTranslation(['runs', 'common']);

  const { data } = useQuery({
    queryKey: ['runs', orgId, run.flowRunId, 'chain'],
    queryFn: () => fetchRunChain(orgId, run.flowRunId),
    staleTime: 30_000,
  });

  if (!data || data.length <= 1) return null;

  return (
    <div
      role="list"
      aria-label={t('runs:chain.ariaLabel')}
      className="flex items-center gap-1 overflow-x-auto border-b border-border bg-sidebar-bg px-4 py-1.5"
    >
      {data.map((entry, index) => {
        const isCurrent = entry.flowRunId === run.flowRunId;
        const shortId = entry.flowRunId.slice(0, 8);
        const statusLabel = t(STATUS_KEY[entry.status]);
        const dot = (
          <span className={cn('h-2 w-2 shrink-0 rounded-full', STATUS_DOT_CLASS[entry.status])} aria-hidden="true" />
        );

        return (
          <div key={entry.flowRunId} role="listitem" className="flex shrink-0 items-center gap-1">
            {index > 0 && (
              <span className="text-muted-fg" aria-hidden="true">
                →
              </span>
            )}
            {isCurrent ? (
              <span
                className="flex items-center gap-1.5 rounded-md bg-muted px-2 py-1 font-mono text-xs font-medium text-fg"
                title={formatDate(new Date(entry.enqueuedAt))}
              >
                {dot}
                {shortId}
                <span className="font-sans font-normal text-muted-fg">· {t('runs:chain.current')}</span>
              </span>
            ) : (
              <Link
                to={`/organizations/${orgId}/runs/${entry.flowRunId}/inspect`}
                title={formatDate(new Date(entry.enqueuedAt))}
                aria-label={`${statusLabel} · ${shortId}`}
                className="flex items-center gap-1.5 rounded-md px-2 py-1 font-mono text-xs text-muted-fg hover:bg-muted hover:text-fg"
              >
                {dot}
                {shortId}
                <span className="font-sans font-normal">
                  · {formatRelativeTime(new Date(entry.enqueuedAt).getTime(), t)}
                </span>
              </Link>
            )}
          </div>
        );
      })}
    </div>
  );
}
