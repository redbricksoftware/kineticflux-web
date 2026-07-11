import { useState } from 'react';
import { Square } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useRunNodeStatusContext } from './runs/RunEventsContext';
import { cancelRun } from '@/api/runs';
import { PillCtaButton } from './toolbar/pill/pillAtoms';

interface StopButtonProps {
  activeFlowRunId: string | null;
  orgId: string;
}

export function StopButton({ activeFlowRunId, orgId }: StopButtonProps) {
  const { t } = useTranslation('canvas');
  const { runStatus } = useRunNodeStatusContext();
  const [pending, setPending] = useState(false);

  if (!activeFlowRunId || runStatus !== 'running') return null;

  return (
    <PillCtaButton
      danger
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
    >
      <Square size={12} /> {t('stop.label')}
    </PillCtaButton>
  );
}
