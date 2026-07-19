import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { FlowRun } from '@kineticflux/shared-dto/runs/flowRun.entity';
import { RunStatusENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { fetchRunChain } from '@/api/runs';
import { STATUS_KEY } from '@/components/runs/statusLabels';
import { formatRelativeTime } from '@/lib/format/relativeTime';
import { formatDate } from '@/i18n/formatters';
import { cn } from '@/lib/utils';

// Solid-dot variants of StatusBadge's pill colors (statusLabels.ts
// STATUS_STYLES color families) — a compact per-entry indicator for the
// horizontal strip; a full pill badge per entry would not fit.
const CHAIN_DOT_CLASS: Record<RunStatusENUM, string> = {
  [RunStatusENUM.RUNNING]: 'bg-amber-500 animate-pulse',
  [RunStatusENUM.QUEUED]: 'bg-blue-500',
  [RunStatusENUM.SUCCEEDED]: 'bg-green-500',
  [RunStatusENUM.FAILED]: 'bg-red-500',
  [RunStatusENUM.TIMED_OUT]: 'bg-orange-500',
  [RunStatusENUM.CANCELLED]: 'bg-zinc-400',
};

export interface RunChainStripProps {
  orgId: string;
  run: FlowRun;
}

/**
 * Horizontal strip of every run in this run's manual-rerun chain, oldest to
 * newest (spec 2026-07-18-rerun-ux D4/D7). Hidden entirely for chainless
 * runs — both before the fetch (no chain markers on the run) and after (the
 * chain fetch resolves to a single entry).
 */
export function RunChainStrip({ orgId, run }: RunChainStripProps) {
  const { t } = useTranslation(['runs', 'common']);

  const isChained =
    run.parentFlowRunId != null || run.rootFlowRunId != null || (run.chainCount ?? 1) > 1;

  const { data } = useQuery({
    queryKey: ['runs', orgId, run.flowRunId, 'chain'],
    queryFn: () => fetchRunChain(orgId, run.flowRunId),
    enabled: isChained,
    staleTime: 30_000,
  });

  if (!isChained || !data || data.length <= 1) return null;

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
        const dotClass = CHAIN_DOT_CLASS[entry.status] ?? 'bg-zinc-300';
        const dot = <span className={cn('h-2 w-2 shrink-0 rounded-full', dotClass)} aria-hidden="true" />;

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
