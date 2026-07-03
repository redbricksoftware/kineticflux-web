import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';
import { useNodes } from '@xyflow/react';
import { SecondaryButton, CancelButton, PrimaryButton, FormDialog } from '@/components/ui';
import { useRunFlow } from '@/api/flows/useRunFlow';
import { useRunNodeStatusContext } from './runs/RunEventsContext';
import { RunWithInputsDialog } from './RunWithInputsDialog';
import type { FlowIoFieldDTO } from '@kineticflux/shared-dto/runs/flowInterface.dto';

interface TestRunButtonProps {
  flow: { flowId: string; isActive: boolean };
  orgId: string;
  canExecute: boolean;
  canEdit: boolean;
  dirty: boolean;
  onSave?: () => Promise<void>;
  onStarted: (flowRunId: string) => void;
}

export function TestRunButton({ flow, orgId, canExecute, canEdit, dirty, onSave, onStarted }: TestRunButtonProps) {
  const { t } = useTranslation('canvas');
  const { runStatus } = useRunNodeStatusContext();
  const mutation = useRunFlow(orgId, flow.flowId);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [inputsDialogOpen, setInputsDialogOpen] = useState(false);

  const isInFlight = runStatus === 'running';
  // Test run requires FLOW_EXECUTE AND FLOW_EDIT per spec §4.10
  const canTestRun = canExecute && canEdit;

  const disabled = !flow.isActive || !canTestRun || isInFlight || mutation.isPending;

  let title: string | undefined;
  if (!flow.isActive) title = t('canvas.testRun.disabled.inactive');
  else if (!canTestRun) title = t('canvas.testRun.disabled.noPermission');
  else if (isInFlight) title = t('canvas.testRun.disabled.inFlight');
  else title = t('canvas.testRun.tooltip');

  // Detect whether the flow has a typed-input trigger with declared fields.
  const nodes = useNodes();
  const inputTriggerNode = nodes.find(
    (n) => (n.data as Record<string, unknown>)?.componentId === 'generic.flow_input_trigger',
  );
  const inputFields: FlowIoFieldDTO[] = Array.isArray(
    (inputTriggerNode?.data as Record<string, unknown> | undefined)?.__inputs,
  )
    ? ((inputTriggerNode!.data as Record<string, unknown>).__inputs as FlowIoFieldDTO[])
    : [];
  const hasTypedInputs = inputFields.length > 0;

  async function executeTestRun(inputs: Record<string, unknown> = {}): Promise<void> {
    const result = await mutation.mutateAsync({ inputs, mode: 'test' });
    onStarted(result.flowRunId);
  }

  async function handleClick(): Promise<void> {
    if (dirty) {
      setDialogOpen(true);
    } else if (hasTypedInputs) {
      setInputsDialogOpen(true);
    } else {
      await executeTestRun();
    }
  }

  return (
    <>
      <SecondaryButton
        type="button"
        data-testid="test-run-button"
        disabled={disabled}
        title={title}
        onClick={() => void handleClick()}
      >
        <Play size={12} /> {t('canvas.testRun')}
      </SecondaryButton>

      {/* W9 — shared FormDialog instead of raw <dialog open> */}
      <FormDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={t('canvas.testRun.unsavedTitle')}
        description={t('canvas.testRun.unsavedBody')}
        size="sm"
        footer={
          <>
            <CancelButton type="button" onClick={() => setDialogOpen(false)}>
              {t('canvas.testRun.cancel')}
            </CancelButton>
            <SecondaryButton
              type="button"
              onClick={() => {
                setDialogOpen(false);
                if (hasTypedInputs) {
                  setInputsDialogOpen(true);
                } else {
                  void executeTestRun();
                }
              }}
            >
              {t('canvas.testRun.testLastSave')}
            </SecondaryButton>
            <PrimaryButton
              type="button"
              onClick={async () => {
                setDialogOpen(false);
                if (onSave) await onSave();
                if (hasTypedInputs) {
                  setInputsDialogOpen(true);
                } else {
                  await executeTestRun();
                }
              }}
            >
              {t('canvas.testRun.saveAndRun')}
            </PrimaryButton>
          </>
        }
      >
        <span />
      </FormDialog>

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
    </>
  );
}
