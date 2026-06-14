import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { StatusBadge } from '@/components/ui/badges';
import type { ListRunsResult } from './cardTypes';

type Intent = 'success' | 'warning' | 'danger' | 'neutral' | 'info';

const STATUS_TO_INTENT: Record<string, Intent> = {
  SUCCEEDED: 'success',
  COMPLETED: 'success',
  FAILED: 'danger',
  RUNNING: 'info',
  BUILDING: 'info',
  QUEUED: 'neutral',
  CANCELLED: 'neutral',
  CANCELLING: 'neutral',
};

function formatDateShort(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(undefined, {
      dateStyle: 'short',
      timeStyle: 'short',
    });
  } catch {
    return iso;
  }
}

function shortId(id: string): string {
  return id.length > 8 ? `${id.slice(0, 8)}…` : id;
}

interface RunsCardProps {
  result: ListRunsResult;
}

export function RunsCard({ result }: RunsCardProps) {
  const { t } = useTranslation('org-assist');

  return (
    <div className="my-2 rounded-lg border border-border bg-card-bg shadow-sm overflow-hidden">
      <div className="px-3 py-2 border-b border-border text-xs font-semibold text-muted-fg uppercase tracking-wide">
        {t('cards.runs.header')}
      </div>
      {result.length === 0 ? (
        <p className="px-3 py-3 text-sm text-muted-fg">{t('cards.runs.empty')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-xs">
            <thead>
              <tr className="border-b border-border text-muted-fg">
                <th className="px-3 py-2 font-medium">{t('cards.runs.colStatus')}</th>
                <th className="px-3 py-2 font-medium">{t('cards.runs.colFlow')}</th>
                <th className="px-3 py-2 font-medium">{t('cards.runs.colEnqueued')}</th>
                <th className="px-3 py-2 font-medium">{t('cards.runs.colFinished')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {result.map((run) => (
                <tr key={run.flowRunId} className="hover:bg-muted/40 transition-colors">
                  <td className="px-3 py-2">
                    <StatusBadge intent={STATUS_TO_INTENT[run.status] ?? 'neutral'}>
                      {run.status}
                    </StatusBadge>
                  </td>
                  <td className="px-3 py-2">
                    <Link
                      to={`/flows/${run.flowId}`}
                      className="text-primary hover:underline font-mono"
                      title={run.flowId}
                    >
                      {shortId(run.flowId)}
                    </Link>
                  </td>
                  <td className="px-3 py-2 text-muted-fg whitespace-nowrap">
                    {formatDateShort(run.enqueuedAt)}
                  </td>
                  <td className="px-3 py-2 text-muted-fg whitespace-nowrap">
                    {formatDateShort(run.finishedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
