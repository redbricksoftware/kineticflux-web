import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { WorkerRowDTO } from '@/api/platform/platformQueueHealth.types';

interface Props {
  open: boolean;
  wedged: WorkerRowDTO[];
  onClose: () => void;
}

export function WedgedWorkerDrawer({ open, wedged, onClose }: Props) {
  const { t } = useTranslation('platform-queue-health');
  if (!open) return null;
  return (
    <aside className="fixed inset-y-0 right-0 z-40 w-96 overflow-y-auto border-l border-border bg-background p-4 shadow-xl">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-semibold">{t('wedged.drawerTitle')}</h2>
        <button className="text-sm text-muted-fg hover:text-fg" onClick={onClose}>
          ×
        </button>
      </div>
      <p className="mb-4 text-xs text-muted-fg">{t('wedged.explanation')}</p>
      <ul className="space-y-3 text-sm">
        {wedged.map((w) => (
          <li key={w.workerId} className="rounded border border-border p-2">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs">{w.workerId}</span>
              <button
                className="text-xs text-link hover:underline"
                onClick={() => void navigator.clipboard.writeText(w.workerId)}
              >
                {t('wedged.copy')}
              </button>
            </div>
            <div className="text-xs text-muted-fg">{w.queue ?? '—'}</div>
            {w.currentJob && (
              <Link
                className="text-link hover:underline"
                to={`/platform/runs/${w.currentJob.flowRunId}`}
              >
                {w.currentJob.flowName}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </aside>
  );
}
