import { useTranslation } from 'react-i18next';
import { AppLink, IconButton, SecondaryButton } from '@/components/ui';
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
    <aside className="fixed inset-y-0 right-0 z-40 w-96 overflow-y-auto border-l border-zinc-200 bg-white p-4 shadow-xl dark:border-white/10 dark:bg-zinc-900">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-semibold">{t('wedged.drawerTitle')}</h2>
        <IconButton type="button" aria-label={t('wedged.drawerTitle')} onClick={onClose}>
          ×
        </IconButton>
      </div>
      <p className="mb-4 text-xs text-zinc-500">{t('wedged.explanation')}</p>
      <ul className="space-y-3 text-sm">
        {wedged.map((w) => (
          <li key={w.workerId} className="rounded border border-zinc-200 p-2 dark:border-white/10">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs">{w.workerId}</span>
              <SecondaryButton
                type="button"
                onClick={() => void navigator.clipboard.writeText(w.workerId)}
              >
                {t('wedged.copy')}
              </SecondaryButton>
            </div>
            <div className="text-xs text-zinc-500">{w.queue ?? '—'}</div>
            {w.currentJob && (
              <AppLink href={`/platform/runs/${w.currentJob.flowRunId}`}>
                {w.currentJob.flowName}
              </AppLink>
            )}
          </li>
        ))}
      </ul>
    </aside>
  );
}
