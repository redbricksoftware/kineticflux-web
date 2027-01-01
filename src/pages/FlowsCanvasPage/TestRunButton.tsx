import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';
import { useEdges, useNodes } from '@xyflow/react';
import { RunTriggerENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { canBeSaved } from '@/canvas/stepsAreSaved';
import { useAlertStore } from '@/stores/alertStore';
import { useRunFlow } from '@/api/flows/useRunFlow';
import { useRunNodeStatusContext } from './runs/RunEventsContext';
import { useTranslatedManifestsCtx } from './nodes/TranslatedManifestsContext';
import { RunWithInputsDialog } from './RunWithInputsDialog';
import { RunTestDataDialog } from './RunTestDataDialog';
import {
  findFlowTriggers,
  findTriggerMapperSampleJson,
  readLastTestRunInput,
  type FlowTriggerOption,
} from './runTestInput';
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
  /** When true, hide the text label and keep only the play icon (driven by canvas width). */
  iconOnly?: boolean;
  onStarted: (flowRunId: string) => void;
}

export function TestRunButton({ flow, orgId, canExecute, canEdit, dirty, onSave, iconOnly = false, onStarted }: TestRunButtonProps) {
  const { t } = useTranslation('canvas');
  const { runStatus } = useRunNodeStatusContext();
  const push = useAlertStore((s) => s.push);
  const nodes = useNodes();
  const edges = useEdges();
  const manifestsById = useTranslatedManifestsCtx();
  const mutation = useRunFlow(orgId, flow.flowId);
  const [inputsDialogOpen, setInputsDialogOpen] = useState(false);
  const [jsonDialogOpen, setJsonDialogOpen] = useState(false);
  const [jsonDialogKey, setJsonDialogKey] = useState(0);
  const [saving, setSaving] = useState(false);

  const isInFlight = runStatus === 'running';
  const isEmpty = nodes.length === 0;
  // Test run requires FLOW_EXECUTE AND FLOW_EDIT per spec §4.10
  const canTestRun = canExecute && canEdit;

  const disabled = !flow.isActive || !canTestRun || isInFlight || isEmpty || saving || mutation.isPending;

  let title: string | undefined;
  if (!flow.isActive) title = t('canvas.testRun.disabled.inactive');
  else if (!canTestRun) title = t('canvas.testRun.disabled.noPermission');
  else if (isInFlight) title = t('canvas.testRun.disabled.inFlight');
  else if (isEmpty) title = t('canvas.testRun.disabled.empty');
  else title = t('canvas.testRun.tooltip');

  // Deliberately canvas-derived, NOT usePublishedRunInputFields: Test Run always
  // executes mode:'test' (flow.draftVersionId), but svc's normalized interface
  // endpoint resolves publishedVersionId FIRST — using it here would show a
  // stale published-version field list while an unpublished draft edit is in
  // flight (RunButton/pill's "Run published" action use the normalized source
  // instead, since they always execute the published version it matches).
  const { inputFields, hasTypedInputs } = useFlowTypedInputs();

  const triggers = findFlowTriggers(
    nodes as Array<{ id: string; data?: Record<string, unknown> }>,
    manifestsById,
  );

  const seedForTrigger = useCallback(
    (trigger: FlowTriggerOption): string => {
      const sample = findTriggerMapperSampleJson(
        trigger,
        nodes as Array<{ id: string; data?: Record<string, unknown> }>,
        edges,
      );
      return sample ?? readLastTestRunInput(flow.flowId, trigger.id) ?? '{}';
    },
    [nodes, edges, flow.flowId],
  );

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
    } else if (triggers.length === 0) {
      await executeTestRun({});
    } else {
      setJsonDialogKey((k) => k + 1);
      setJsonDialogOpen(true);
    }
  }

  const label = dirty ? t('pill.saveAndTest') : t('pill.runTest');

  return (
    <>
      <PillQuietButton
        data-testid="test-run-button"
        disabled={disabled}
        iconOnly={iconOnly}
        compact={iconOnly}
        aria-label={label}
        title={title ?? label}
        className={iconOnly ? 'justify-center' : 'justify-center'}
        onClick={() => void handleClick()}
      >
        <Play size={12} className="shrink-0" />
        {!iconOnly && <span>{label}</span>}
      </PillQuietButton>

      {hasTypedInputs && (
        <RunWithInputsDialog
          key={inputFields.map((f) => f.name).join(',')}
          open={inputsDialogOpen}
          fields={inputFields}
          onSubmit={async (values) => {
            await executeTestRun(values);
            setInputsDialogOpen(false);
          }}
          onClose={() => setInputsDialogOpen(false)}
        />
      )}

      {!hasTypedInputs && jsonDialogOpen && triggers.length > 0 && (
        <RunTestDataDialog
          key={jsonDialogKey}
          open={jsonDialogOpen}
          flowId={flow.flowId}
          triggers={triggers}
          seedForTrigger={seedForTrigger}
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
