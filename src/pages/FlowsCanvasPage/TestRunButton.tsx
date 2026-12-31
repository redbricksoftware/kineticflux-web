import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';
import { useNodes } from '@xyflow/react';
import { RunTriggerENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { canBeSaved } from '@/canvas/stepsAreSaved';
import { useAlertStore } from '@/stores/alertStore';
import { useRunFlow } from '@/api/flows/useRunFlow';
import { useRunNodeStatusContext } from './runs/RunEventsContext';
import { RunWithInputsDialog } from './RunWithInputsDialog';
import { RunTestDataDialog } from './RunTestDataDialog';
import { findMapperSampleJson, readLastTestRunInput } from './runTestInput';
import { useFlowTypedInputs } from './hooks/useFlowTypedInputs';
import { PillQuietButton } from './toolbar/pill/pillAtoms';

interface TestRunButtonProps {
  flow: { flowId: string; isActive: boolean };
  orgId: string;
  canExecute: boolean;
  canEdit: boolean;
  dirty: boolean;
  /** Resolves `true` on save success, `false` on failure (WEB-BUG-003) — a
   *  falsy result must block the run below. */
  onSave?: () => Promise<boolean>;
  onStarted: (flowRunId: string) => void;
}

export function TestRunButton({ flow, orgId, canExecute, canEdit, dirty, onSave, onStarted }: TestRunButtonProps) {
  const { t } = useTranslation('canvas');
  const { runStatus } = useRunNodeStatusContext();
  const push = useAlertStore((s) => s.push);
  const nodes = useNodes();
  const mutation = useRunFlow(orgId, flow.flowId);
  const [inputsDialogOpen, setInputsDialogOpen] = useState(false);
  const [jsonDialogOpen, setJsonDialogOpen] = useState(false);
  const [jsonSeed, setJsonSeed] = useState('{}');
  const [jsonDialogKey, setJsonDialogKey] = useState(0);
  const [saving, setSaving] = useState(false);

  const isInFlight = runStatus === 'running';
  // Test run requires FLOW_EXECUTE AND FLOW_EDIT per spec §4.10
  const canTestRun = canExecute && canEdit;

  const disabled = !flow.isActive || !canTestRun || isInFlight || saving || mutation.isPending;

  let title: string | undefined;
  if (!flow.isActive) title = t('canvas.testRun.disabled.inactive');
  else if (!canTestRun) title = t('canvas.testRun.disabled.noPermission');
  else if (isInFlight) title = t('canvas.testRun.disabled.inFlight');
  else title = t('canvas.testRun.tooltip');

  // Deliberately canvas-derived, NOT usePublishedRunInputFields: Test Run always
  // executes mode:'test' (flow.draftVersionId), but svc's normalized interface
  // endpoint resolves publishedVersionId FIRST — using it here would show a
  // stale published-version field list while an unpublished draft edit is in
  // flight (RunButton/pill's "Run published" action use the normalized source
  // instead, since they always execute the published version it matches).
  const { inputFields, hasTypedInputs } = useFlowTypedInputs();

  async function executeTestRun(inputs: Record<string, unknown> = {}): Promise<void> {
    const result = await mutation.mutateAsync({
      inputs,
      mode: 'test',
      triggeredBy: RunTriggerENUM.MANUAL_UI,
    });
    onStarted(result.flowRunId);
  }

  async function handleClick(): Promise<void> {
    // WEB-BUG-003: a failed save must block the run — don't fire against
    // the stale last-saved graph. The error toast (if any) is already shown
    // by the onSave implementation.
    if (dirty && onSave) {
      setSaving(true);
      const saved = await onSave().finally(() => setSaving(false));
      if (!saved) return;
    } else if (!canBeSaved()) {
      // Half of a value is no edit yet, so there is nothing to save; the run would take the value before it.
      push({ variant: 'error', title: t('canvas.unreadableField.run') });
      return;
    }
    if (hasTypedInputs) {
      setInputsDialogOpen(true);
    } else {
      const sample = findMapperSampleJson(nodes as Array<{ data?: Record<string, unknown> }>);
      const last = sample ?? readLastTestRunInput(flow.flowId) ?? '{}';
      setJsonSeed(last);
      setJsonDialogKey((k) => k + 1);
      setJsonDialogOpen(true);
    }
  }

  return (
    <>
      <PillQuietButton
        data-testid="test-run-button"
        disabled={disabled}
        title={title}
        className="min-w-[7.25rem] justify-center"
        onClick={() => void handleClick()}
      >
        <Play size={12} /> {dirty ? t('pill.saveAndTest') : t('pill.runTest')}
      </PillQuietButton>

      {hasTypedInputs && (
        <RunWithInputsDialog
          key={inputFields.map((f) => f.name).join(',')}
          open={inputsDialogOpen}
          fields={inputFields}
          onSubmit={(values) => {
            setInputsDialogOpen(false);
            void executeTestRun(values);
          }}
          onClose={() => setInputsDialogOpen(false)}
        />
      )}

      {!hasTypedInputs && jsonDialogOpen && (
        <RunTestDataDialog
          key={jsonDialogKey}
          open={jsonDialogOpen}
          flowId={flow.flowId}
          initialJson={jsonSeed}
          onSubmit={(values) => {
            setJsonDialogOpen(false);
            void executeTestRun(values);
          }}
          onClose={() => setJsonDialogOpen(false)}
        />
      )}
    </>
  );
}
