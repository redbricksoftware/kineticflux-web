import { useState } from 'react';
import { Square } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useRunEventsContext } from './runs/RunEventsContext';
import { cancelRun } from '@/api/runs';

interface StopButtonProps {
  activeFlowRunId: string | null;
  orgId: string;
}

export function StopButton({ activeFlowRunId, orgId }: StopButtonProps) {
  const { t } = useTranslation('canvas');
  const { runStatus } = useRunEventsContext();
  const [pending, setPending] = useState(false);

  if (!activeFlowRunId || runStatus !== 'running') return null;

  return (
    <button
      type="button"
      onClick={async () => {
        setPending(true);
        try {
          await cancelRun(orgId, activeFlowRunId);
        } catch (e) {
          // 409 = run already terminal (race between user click and SSE
          // delivering run-finished). Swallow silently; UI catches up on the
          // next SSE frame. Re-throw anything else.
          const status = (e as { response?: { status?: number } }).response?.status;
          if (status !== 409) throw e;
        } finally {
          setPending(false);
        }
      }}
      disabled={pending}
      data-testid="stop-button"
      aria-label={t('stop.ariaLabel')}
      className="absolute top-3 right-24 z-10 inline-flex items-center gap-1 rounded bg-red-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
    >
      <Square size={12} /> {t('stop.label')}
    </button>
  );
}
