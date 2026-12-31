import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Sparkles } from 'lucide-react';
import type { FlowRun } from '@kineticflux/shared-dto/runs/flowRun.entity';
import { RunStatusENUM, FlowRunKindENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { useRunDiagnosis } from '@/api/runs/useRunDiagnosis';
import { useAssistantStore } from '@/stores/assistantStore';
import { SecondaryButton } from '@/components/ui';
import { redactRunText } from '@/lib/redactRunOutput';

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
 * diagnosis (its own, or one of the same error) yet. NOTE: this
 * includes a run whose OWN diagnosis exists but is itself FAILED (generation
 * failed) — the button stays hidden rather than offering a retry. Recorded
 * as-is per AUTODIAG Task 7 review; not changed here.
 *
 * Clicking hands the failure context (run id + error message) to Assist via
 * `open('panel')` + `setPendingComposerDraft(run.flowId, text)` (NOT
 * `setComposerDraft` directly, and `composerAutoSend` is never touched) and
 * navigates to the flow's canvas (`/flows/:flowId`), since `<AssistantPanel>`
 * only mounts inside `FlowsCanvasPage`. `pendingComposerDraft`
 * (assistantStore.ts) is target-scoped and drained CONVERGENTLY by a
 * re-applying effect in `AssistantPanel/composer.tsx` — see that field's doc
 * comment for the full mechanism and why two earlier, simpler designs both
 * proved racy.
 */
export function DiagnoseWithAssistButton({ run, orgId }: DiagnoseWithAssistButtonProps) {
  const { t } = useTranslation('runs');
  const navigate = useNavigate();
  const openAssistPanel = useAssistantStore((s) => s.open);
  const setPendingComposerDraft = useAssistantStore((s) => s.setPendingComposerDraft);

  const eligible = DIAGNOSABLE_STATUSES.has(run.status) && run.kind === FlowRunKindENUM.FULL;

  const { data, isLoading } = useRunDiagnosis(orgId, run.flowRunId, { enabled: eligible });

  const isDiagnosed = data && (data.relation === 'OWN' || data.isSameError);
  if (!eligible || isLoading || isDiagnosed) return null;

  function handleClick() {
    // The draft goes to a model vendor and into the stored conversation.
    const errorMessage = redactRunText((run.error as RunTerminalError | null)?.message ?? '');
    const template = t('diagnosis.manualButton.prefillTemplate', {
      runId: run.flowRunId,
      errorMessage,
    });
    openAssistPanel('panel');
    setPendingComposerDraft(run.flowId, template);
    navigate(`/flows/${run.flowId}`);
  }

  return (
    <SecondaryButton type="button" onClick={handleClick} className="shrink-0 whitespace-nowrap">
      <Sparkles size={13} aria-hidden="true" />
      {t('diagnosis.manualButton.label')}
    </SecondaryButton>
  );
}
