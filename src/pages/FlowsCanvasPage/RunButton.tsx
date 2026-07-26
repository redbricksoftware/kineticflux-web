import { useState } from 'react';
import { Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FormDialog, CancelButton, SecondaryButton, PrimaryButton } from '@/components/ui';
import { useRunFlow } from '@/api/flows/useRunFlow';
import { useRunNodeStatusContext } from './runs/RunEventsContext';
import { RunWithInputsDialog } from './RunWithInputsDialog';
import { usePublishedRunInputFields } from './hooks/usePublishedRunInputFields';
import { PillCtaButton, PillQuietButton } from './toolbar/pill/pillAtoms';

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
  /** Resolves `true` on save success, `false` on failure (WEB-BUG-003) — a
   *  falsy result must block the run below. */
  onSave?: () => Promise<boolean>;
  onStarted: (flowRunId: string) => void;
  /** 'cta' (default) = accent pill; 'quiet' = ghost pill for the read-only overlay */
  appearance?: 'cta' | 'quiet';
}

// ── Component ─────────────────────────────────────────────────────────────────

export function RunButton({
  flow,
  orgId,
  canExecute,
  dirty,
  publishedVersionId,
  onSave,
  onStarted,
  appearance = 'cta',
}: Props) {
  const { t } = useTranslation('canvas');
  const { runStatus } = useRunNodeStatusContext();
  const mutation = useRunFlow(orgId, flow.flowId);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [inputsDialogOpen, setInputsDialogOpen] = useState(false);

  // RunButton always executes mode:'prod' (flow.publishedVersionId) — the
  // normalized-first data source is correct here (unlike TestRunButton).
  const { inputFields, hasTypedInputs } = usePublishedRunInputFields(orgId, flow.flowId);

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
    // WEB-BUG-003: a failed save must block the run — don't fire against
    // the stale last-saved graph. The error toast (if any) is already shown
    // by the onSave implementation.
    if (onSave) {
      const saved = await onSave();
      if (!saved) return;
    }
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
      {appearance === 'cta' ? (
        <PillCtaButton
          data-testid="run-button"
          disabled={disabled}
          title={title}
          onClick={() => void handleClick()}
        >
          <Play size={12} /> {t('canvas.run')}
        </PillCtaButton>
      ) : (
        <PillQuietButton
          data-testid="run-button"
          disabled={disabled}
          title={title}
          onClick={() => void handleClick()}
        >
          <Play size={12} /> {t('canvas.run')}
        </PillQuietButton>
      )}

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
