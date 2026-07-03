import { useState } from 'react';
import { Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNodes } from '@xyflow/react';
import { FormDialog, CancelButton, SecondaryButton, PrimaryButton } from '@/components/ui';
import { useRunFlow } from '@/api/flows/useRunFlow';
import { useRunNodeStatusContext } from './runs/RunEventsContext';
import { RunWithInputsDialog } from './RunWithInputsDialog';
import type { FlowIoFieldDTO } from '@kineticflux/shared-dto/runs/flowInterface.dto';

// ── Types ──────────────────────────────────────────────────────────────────────

interface FlowSlim {
  flowId: string;
  isActive: boolean;
}

interface Props {
  flow: FlowSlim;
  orgId: string;
  canExecute: boolean;
  dirty: boolean;
  /** If null/undefined, the flow has no published version — Run button shows tooltip */
  publishedVersionId?: string | null;
  onSave?: () => Promise<void>;
  onStarted: (flowRunId: string) => void;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function RunButton({ flow, orgId, canExecute, dirty, publishedVersionId, onSave, onStarted }: Props) {
  const { t } = useTranslation('canvas');
  const { runStatus } = useRunNodeStatusContext();
  const mutation = useRunFlow(orgId, flow.flowId);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [inputsDialogOpen, setInputsDialogOpen] = useState(false);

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

  // Compute disabled state + tooltip
  const isInFlight = runStatus === 'running';
  const hasNoPublished = publishedVersionId === null || publishedVersionId === undefined;
  const disabled =
    !flow.isActive ||
    !canExecute ||
    isInFlight ||
    mutation.isPending ||
    hasNoPublished;

  let title: string | undefined;
  if (!flow.isActive) {
    title = t('canvas.testRun.disabled.inactive');
  } else if (!canExecute) {
    title = t('canvas.testRun.disabled.noPermission');
  } else if (isInFlight) {
    title = t('canvas.testRun.disabled.inFlight');
  } else if (hasNoPublished) {
    title = t('canvas.run.disabled.noPublished');
  } else if (publishedVersionId) {
    title = t('canvas.run.tooltip');
  }

  async function executeRun(inputs: Record<string, unknown> = {}): Promise<void> {
    const result = await mutation.mutateAsync({ inputs, mode: 'prod' });
    onStarted(result.flowRunId);
  }

  async function handleClick(): Promise<void> {
    if (dirty) {
      setDialogOpen(true);
    } else if (hasTypedInputs) {
      setInputsDialogOpen(true);
    } else {
      await executeRun();
    }
  }

  async function handleSaveAndRun(): Promise<void> {
    setDialogOpen(false);
    if (onSave) await onSave();
    if (hasTypedInputs) {
      setInputsDialogOpen(true);
    } else {
      await executeRun();
    }
  }

  async function handleRunAnyway(): Promise<void> {
    setDialogOpen(false);
    if (hasTypedInputs) {
      setInputsDialogOpen(true);
    } else {
      await executeRun();
    }
  }

  return (
    <>
      <PrimaryButton
        type="button"
        data-testid="run-button"
        disabled={disabled}
        title={title}
        onClick={() => void handleClick()}
      >
        <Play data-slot="icon" size={12} /> {t('canvas.run')}
      </PrimaryButton>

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
            <SecondaryButton type="button" onClick={() => void handleRunAnyway()}>
              {t('canvas.testRun.testLastSave')}
            </SecondaryButton>
            <PrimaryButton type="button" onClick={() => void handleSaveAndRun()}>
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
            void executeRun(values);
          }}
          onClose={() => setInputsDialogOpen(false)}
        />
      )}
    </>
  );
}
