import { type MouseEvent, useState } from 'react';
import { Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/auth/authStore';
import { useRunPartial } from '../runs/useRunPartial';
import { useRunEventsContext } from '../runs/RunEventsContext';
import { useCanvasRunControls } from './CanvasRunControlsContext';

interface Props {
  vertexId: string;
}

export function VertexRunButton({ vertexId }: Props) {
  const orgId = useAuthStore(
    (s) => s.userPermissions.find((p) => p.organizationId !== null)?.organizationId ?? '',
  );
  const { flowId, canExecute, dirty, ensureSaved, onRunStarted } = useCanvasRunControls();
  const { runStatus } = useRunEventsContext();
  const { t } = useTranslation('canvas');
  const [dialogOpen, setDialogOpen] = useState(false);

  // Hooks must run unconditionally; pass empty flowId when not yet available.
  const mutation = useRunPartial({ orgId, flowId: flowId ?? '' });

  if (!flowId || !canExecute) return null;

  const isInFlight = runStatus === 'running';
  const disabled = isInFlight || mutation.isPending;
  const title = isInFlight ? t('node.run.alreadyRunning') : t('node.run.title');

  async function executeRun(): Promise<void> {
    const { flowRunId } = await mutation.mutateAsync({
      targetVertexId: vertexId,
      reuseStrategy: 'RERUN_ALL',
    });
    onRunStarted(flowRunId, { seedBuildingVertexId: vertexId });
  }

  async function handleSaveAndRun(): Promise<void> {
    setDialogOpen(false);
    await ensureSaved();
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
        className="inline-flex h-5 w-5 items-center justify-center rounded text-muted-fg hover:bg-muted hover:text-fg disabled:opacity-50"
      >
        <Play size={12} />
      </button>

      {dialogOpen && (
        <Dialog open onOpenChange={(isOpen) => { if (!isOpen) setDialogOpen(false); }}>
          <DialogContent
            className="max-w-sm [&>button]:hidden"
            aria-describedby={undefined}
            role="dialog"
            aria-label={t('node.run.unsavedTitle')}
          >
            <DialogHeader>
              <DialogTitle>{t('node.run.unsavedTitle')}</DialogTitle>
              <DialogDescription>
                {t('node.run.unsavedBody')}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                onClick={(e) => { e.stopPropagation(); setDialogOpen(false); }}
              >
                {t('node.run.cancel')}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={(e) => { e.stopPropagation(); void handleRunAnyway(); }}
              >
                {t('node.run.runAnyway')}
              </Button>
              <Button
                type="button"
                onClick={(e) => { e.stopPropagation(); void handleSaveAndRun(); }}
              >
                {t('node.run.saveAndRun')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
