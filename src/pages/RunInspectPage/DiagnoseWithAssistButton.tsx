import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Sparkles } from 'lucide-react';
import type { FlowRun } from '@kineticflux/shared-dto/runs/flowRun.entity';
import { RunStatusENUM, FlowRunKindENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { useRunDiagnosis } from '@/api/runs/useRunDiagnosis';
import { useAssistantStore } from '@/stores/assistantStore';
import { SecondaryButton } from '@/components/ui';

export interface DiagnoseWithAssistButtonProps {
  run: FlowRun;
  orgId: string;
}

const DIAGNOSABLE_STATUSES: ReadonlySet<RunStatusENUM> = new Set([
  RunStatusENUM.FAILED,
  RunStatusENUM.TIMED_OUT,
]);

interface RunTerminalError {
  type?: string;
  message?: string;
}

/**
 * Free, manual "Diagnose with Assist" trigger for the run-inspect header
 * (AUTODIAG Task 7). Visible only when auto-diagnosis wouldn't already have
 * fired/produced something to show: a terminal-failed FULL run with no
 * diagnosis data (own or the flow's latest fallback) yet. Clicking hands the
 * failure context (run id + error message) to Assist as a prefilled,
 * NOT auto-sent draft — same known cross-page limitation as DiagnosisPanel's
 * "Open in Assist" (see the doc comment on that component): `<AssistantPanel>`
 * only mounts inside FlowsCanvasPage, and its `setActiveFlow` effect resets
 * `composerDraft` on navigation, so the prefill may not survive the trip to
 * the canvas until a follow-up store fix lands. Navigating there anyway is
 * still strictly better than a click with no visible effect at all.
 */
export function DiagnoseWithAssistButton({ run, orgId }: DiagnoseWithAssistButtonProps) {
  const { t } = useTranslation('runs');
  const navigate = useNavigate();
  const openAssistPanel = useAssistantStore((s) => s.open);
  const setComposerDraft = useAssistantStore((s) => s.setComposerDraft);

  const { data, isLoading } = useRunDiagnosis(orgId, run.flowRunId, {
    enabled: DIAGNOSABLE_STATUSES.has(run.status) && run.kind === FlowRunKindENUM.FULL,
  });

  const eligible = DIAGNOSABLE_STATUSES.has(run.status) && run.kind === FlowRunKindENUM.FULL;
  if (!eligible || isLoading || data) return null;

  function handleClick() {
    const errorMessage = (run.error as RunTerminalError | null)?.message ?? '';
    const template = t('diagnosis.manualButton.prefillTemplate', {
      runId: run.flowRunId,
      errorMessage,
    });
    openAssistPanel('panel');
    setComposerDraft(template);
    navigate(`/flows/${run.flowId}`);
  }

  return (
    <SecondaryButton type="button" onClick={handleClick}>
      <Sparkles size={13} aria-hidden="true" />
      {t('diagnosis.manualButton.label')}
    </SecondaryButton>
  );
}
