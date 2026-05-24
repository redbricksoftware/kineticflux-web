import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { WorkerRowDTO } from '@/api/platform/platformQueueHealth.types';

function stateColor(state: WorkerRowDTO['state']): string {
  if (state === 'wedged') return 'text-red-700';
  if (state === 'idle') return 'text-amber-700';
  return 'text-emerald-700';
}

export function LiveWorkersTable({ workers }: { workers: WorkerRowDTO[] }) {
  const { t } = useTranslation('platform-queue-health');
  if (workers.length === 0) {
    return <div className="text-sm text-muted-fg">{t('workers.empty')}</div>;
  }
  const sorted = [...workers].sort((a, b) => {
    if (a.state === 'wedged' && b.state !== 'wedged') return -1;
    if (b.state === 'wedged' && a.state !== 'wedged') return 1;
    return b.startedAt.localeCompare(a.startedAt);
  });
  return (
    <table className="min-w-full text-sm">
      <thead>
        <tr className="border-b text-left text-xs text-muted-fg">
          <th className="py-1 pr-3">{t('workers.col.workerId')}</th>
          <th className="py-1 pr-3">{t('workers.col.queue')}</th>
          <th className="py-1 pr-3">{t('workers.col.version')}</th>
          <th className="py-1 pr-3">{t('workers.col.started')}</th>
          <th className="py-1 pr-3">{t('workers.col.state')}</th>
          <th className="py-1 pr-3">{t('workers.col.currentJob')}</th>
        </tr>
      </thead>
      <tbody>
        {sorted.map((w) => (
          <tr key={w.workerId} className="border-b last:border-b-0">
            <td className="py-1 pr-3 font-mono text-xs">{w.workerId}</td>
            <td className="py-1 pr-3">{w.queue ?? '—'}</td>
            <td className="py-1 pr-3">{w.version}</td>
            <td className="py-1 pr-3">{new Date(w.startedAt).toLocaleTimeString()}</td>
            <td className={`py-1 pr-3 font-medium ${stateColor(w.state)}`}>
              {t(`workers.state.${w.state}`)}
            </td>
            <td className="py-1 pr-3">
              {w.currentJob ? (
                <Link
                  className="text-link hover:underline"
                  to={`/platform/runs/${w.currentJob.flowRunId}`}
                >
                  {w.currentJob.flowName}
                </Link>
              ) : (
                <span className="text-muted-fg">—</span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
