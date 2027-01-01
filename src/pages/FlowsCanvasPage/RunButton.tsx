import { useState } from 'react';
import { Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FormDialog, CancelButton, PrimaryButton } from '@/components/ui';
import { canBeSaved } from '@/canvas/stepsAreSaved';
import { useRunFlow } from '@/api/flows/useRunFlow';
import { useRunNodeStatusContext } from './runs/RunEventsContext';
import { RunWithInputsDialog } from './RunWithInputsDialog';
import { RunTestDataDialog } from './RunTestDataDialog';
import { usePublishedRunInputFields } from './hooks/usePublishedRunInputFields';
import { useWebhookRunDialog } from './hooks/useWebhookRunDialog';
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
  onStarted,
  appearance = 'cta',
}: Props) {
  const { t } = useTranslation('canvas');
  const { runStatus } = useRunNodeStatusContext();
  const mutation = useRunFlow(orgId, flow.flowId);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [inputsDialogOpen, setInputsDialogOpen] = useState(false);
  const [webhookDialogOpen, setWebhookDialogOpen] = useState(false);
  const [webhookDialogKey, setWebhookDialogKey] = useState(0);

  // RunButton always executes mode:'prod' (flow.publishedVersionId) — the
  // normalized-first data source is correct here (unlike TestRunButton).
  const { inputFields, hasTypedInputs } = usePublishedRunInputFields(orgId, flow.flowId);
  const {
    webhookTriggers,
    hasWebhookTriggers,
    seedForTrigger,
    asyncSeedForTrigger,
  } = useWebhookRunDialog(orgId, flow.flowId);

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

  function openRunInputOrExecute(): void {
    if (hasTypedInputs) {
      setInputsDialogOpen(true);
    } else if (hasWebhookTriggers) {
      setWebhookDialogKey((k) => k + 1);
      setWebhookDialogOpen(true);
    } else {
      void executeRun();
    }
  }

  function handleClick(): void {
    // The published version runs, with or without a save: say so.
    if (dirty || !canBeSaved()) {
      setDialogOpen(true);
    } else {
      openRunInputOrExecute();
    }
  }

  function handleRunAnyway(): void {
    setDialogOpen(false);
    openRunInputOrExecute();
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
        description={t('canvas.run.unsavedBody')}
        size="sm"
        footer={
          <>
            <CancelButton type="button" onClick={() => setDialogOpen(false)}>
              {t('canvas.testRun.cancel')}
            </CancelButton>
            <PrimaryButton type="button" onClick={() => void handleRunAnyway()}>
              {t('pill.runPublished')}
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
          onSubmit={async (values) => {
            await executeRun(values);
            setInputsDialogOpen(false);
          }}
          onClose={() => setInputsDialogOpen(false)}
        />
      )}

      {!hasTypedInputs && webhookDialogOpen && hasWebhookTriggers && (
        <RunTestDataDialog
          key={webhookDialogKey}
          open={webhookDialogOpen}
          flowId={flow.flowId}
          triggers={webhookTriggers}
          seedForTrigger={seedForTrigger}
          asyncSeedForTrigger={asyncSeedForTrigger}
          title={t('canvas.run.webhookDialog.title')}
          description={t('canvas.run.webhookDialog.description')}
          submitLabel={t('canvas.run')}
          onSendEmpty={() => {
            setWebhookDialogOpen(false);
            void executeRun({});
          }}
          onSubmit={(values) => {
            setWebhookDialogOpen(false);
            void executeRun(values);
          }}
          onClose={() => setWebhookDialogOpen(false)}
        />
      )}
    </>
  );
}
