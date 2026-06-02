import { useState } from 'react';
import { Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FormDialog, CancelButton, SecondaryButton, PrimaryButton } from '@/components/ui';
import { useRunFlow } from '@/api/flows/useRunFlow';
import { useRunEventsContext } from './runs/RunEventsContext';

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
  const { runStatus } = useRunEventsContext();
  const mutation = useRunFlow(orgId, flow.flowId);
  const [dialogOpen, setDialogOpen] = useState(false);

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
    title = t('canvas.testRun.disabled.inactive');
  } else if (publishedVersionId) {
    title = t('canvas.run.tooltip');
  }

  async function executeRun(): Promise<void> {
    const result = await mutation.mutateAsync({ inputs: {}, mode: 'prod' });
    onStarted(result.flowRunId);
  }

  async function handleClick(): Promise<void> {
    if (dirty) {
      setDialogOpen(true);
    } else {
      await executeRun();
    }
  }

  async function handleSaveAndRun(): Promise<void> {
    setDialogOpen(false);
    if (onSave) await onSave();
    await executeRun();
  }

  async function handleRunAnyway(): Promise<void> {
    setDialogOpen(false);
    await executeRun();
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
    </>
  );
}
