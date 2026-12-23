import { useState } from 'react';
import { Square } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useRunNodeStatusContext } from './runs/RunEventsContext';
import { cancelRun } from '@/api/runs';
import { httpStatusOf, messageFor } from '@/lib/httpError';
import { useAlertStore } from '@/stores/alertStore';
import { PillCtaButton } from './toolbar/pill/pillAtoms';

interface StopButtonProps {
  activeFlowRunId: string | null;
  orgId: string;
  /**
   * FLOW_EXECUTE gate (WEB-SEC-009). Unlike RunButton/TestRunButton, this
   * component previously had no permission prop at all — a viewer without
   * execute permission could see and click Stop on an in-flight run.
   * Self-checked here (not just at the caller) to match the RunButton
   * defense-in-depth pattern: a future caller that forgets to gate visibility
   * still can't render a live Stop control.
   */
  canExecute: boolean;
}

export function StopButton({ activeFlowRunId, orgId, canExecute }: StopButtonProps) {
  const { t } = useTranslation('canvas');
  const { runStatus } = useRunNodeStatusContext();
  const pushAlert = useAlertStore((s) => s.push);
  const [pending, setPending] = useState(false);

  if (!activeFlowRunId || runStatus !== 'running' || !canExecute) return null;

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
          // next SSE frame. After anything else the run goes on.
          if (httpStatusOf(e) !== 409) pushAlert({ variant: 'error', title: t('stop.failed'), description: messageFor(e, t) });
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
