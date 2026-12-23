import { type MouseEvent, useState } from 'react';
import { Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FormDialog, CancelButton, SecondaryButton, PrimaryButton } from '@/components/ui';
import { canBeSaved } from '@/canvas/stepsAreSaved';
import { useAlertStore } from '@/stores/alertStore';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useRunPartial } from '../runs/useRunPartial';
import { useRunNodeStatusContext } from '../runs/RunEventsContext';
import { useCanvasRunControls } from './CanvasRunControlsContext';

interface Props {
  vertexId: string;
}

export function VertexRunButton({ vertexId }: Props) {
  const orgId = useActiveOrgId() ?? '';
  const { flowId, canExecute, dirty, ensureSaved, onRunStarted } = useCanvasRunControls();
  const { runStatus } = useRunNodeStatusContext();
  const { t } = useTranslation('canvas');
  const push = useAlertStore((s) => s.push);
  const [dialogOpen, setDialogOpen] = useState(false);

  // Hooks must run unconditionally; pass empty flowId when not yet available.
  const mutation = useRunPartial({ orgId, flowId: flowId ?? '' });

  if (!flowId || !canExecute) return null;

  const isInFlight = runStatus === 'running';
  const disabled = isInFlight || mutation.isPending;
  const title = isInFlight ? t('node.run.alreadyRunning') : t('node.run.title');

  async function executeRun(): Promise<void> {
    try {
      const { flowRunId } = await mutation.mutateAsync({
        targetVertexId: vertexId,
        reuseStrategy: 'RERUN_ALL',
      });
      onRunStarted(flowRunId, { seedBuildingVertexId: vertexId });
    } catch {
      // Mutation failures are handled by useRunPartial's onError callback
      // (the hook shows an error toast). Catch here so that `void executeRun()`
      // at the call sites does not produce an unhandled promise rejection.
      // web-24-F1: add user-visible inline error feedback here once tracked.
    }
  }

  async function handleSaveAndRun(): Promise<void> {
    setDialogOpen(false);
    // WEB-BUG-003: a failed save must block the run — otherwise RERUN_ALL
    // fires against the stale last-saved topology. ensureSaved's error
    // toast (if any) has already been shown by handleSave; nothing more to
    // surface here.
    const saved = await ensureSaved();
    if (!saved) return;
    await executeRun();
  }

  async function handleRunAnyway(): Promise<void> {
    setDialogOpen(false);
    await executeRun();
  }

  const onClick = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (disabled) return;
    if (dirty) {
      setDialogOpen(true);
    } else if (!canBeSaved()) {
      push({ variant: 'error', title: t('canvas.unreadableField.run') });
    } else {
      void executeRun();
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        title={title}
        aria-label={t('node.run.ariaLabel')}
        data-testid="vertex-run-button"
        className="pointer-events-auto inline-flex h-5 w-5 items-center justify-center rounded text-muted-fg hover:bg-muted hover:text-fg disabled:opacity-50"
      >
        <Play size={12} />
      </button>

      <FormDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={t('node.run.unsavedTitle')}
        description={t('node.run.unsavedBody')}
        size="sm"
        footer={
          <>
            <CancelButton
              type="button"
              onClick={(e) => { e.stopPropagation(); setDialogOpen(false); }}
            >
              {t('node.run.cancel')}
            </CancelButton>
            <SecondaryButton
              type="button"
              onClick={(e) => { e.stopPropagation(); void handleRunAnyway(); }}
            >
              {t('node.run.runAnyway')}
            </SecondaryButton>
            <PrimaryButton
              type="button"
              onClick={(e) => { e.stopPropagation(); void handleSaveAndRun(); }}
            >
              {t('node.run.saveAndRun')}
            </PrimaryButton>
          </>
        }
      >
        <span />
      </FormDialog>
    </>
  );
}
