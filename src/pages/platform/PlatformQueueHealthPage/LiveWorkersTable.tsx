import { useTranslation } from 'react-i18next';
import { AppLink, Table, TableHead, TableBody, TableRow, TableHeader, TableCell } from '@/components/ui';
import type { WorkerRowDTO } from '@/api/platform/platformQueueHealth.types';

function stateColor(state: WorkerRowDTO['state']): string {
  if (state === 'wedged') return 'text-red-700 dark:text-red-400';
  if (state === 'idle') return 'text-amber-700 dark:text-amber-400';
  return 'text-emerald-700 dark:text-emerald-400';
}

export function LiveWorkersTable({ workers }: { workers: WorkerRowDTO[] }) {
  const { t } = useTranslation('platform-queue-health');
  if (workers.length === 0) {
    return <div className="text-sm text-zinc-500">{t('workers.empty')}</div>;
  }
  const sorted = [...workers].sort((a, b) => {
    if (a.state === 'wedged' && b.state !== 'wedged') return -1;
    if (b.state === 'wedged' && a.state !== 'wedged') return 1;
    return b.startedAt.localeCompare(a.startedAt);
  });
  return (
    <Table>
      <TableHead>
        <TableRow>
          <TableHeader>{t('workers.col.workerId')}</TableHeader>
          <TableHeader>{t('workers.col.queue')}</TableHeader>
          <TableHeader>{t('workers.col.version')}</TableHeader>
          <TableHeader>{t('workers.col.started')}</TableHeader>
          <TableHeader>{t('workers.col.state')}</TableHeader>
          <TableHeader>{t('workers.col.currentJob')}</TableHeader>
        </TableRow>
      </TableHead>
      <TableBody>
        {sorted.map((w) => (
          <TableRow key={w.workerId}>
            <TableCell className="font-mono text-xs">{w.workerId}</TableCell>
            <TableCell>{w.queue ?? '—'}</TableCell>
            <TableCell>{w.version}</TableCell>
            <TableCell>{new Date(w.startedAt).toLocaleTimeString()}</TableCell>
            <TableCell className={`font-medium ${stateColor(w.state)}`}>
              {t(`workers.state.${w.state}`)}
            </TableCell>
            <TableCell>
              {w.currentJob ? (
                <AppLink href={`/platform/runs/${w.currentJob.flowRunId}`}>
                  {w.currentJob.flowName}
                </AppLink>
              ) : (
                <span className="text-zinc-500">—</span>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
