import { useState } from 'react';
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
    title = t('canvas.testRun.tooltip');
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
      <button
        type="button"
        data-testid="run-button"
        disabled={disabled}
        title={title}
        onClick={() => void handleClick()}
        className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
      >
        <Play size={12} /> {t('canvas.testRun')}
      </button>

      {dialogOpen && (
        <Dialog open onOpenChange={(isOpen) => { if (!isOpen) setDialogOpen(false); }}>
          <DialogContent
            className="max-w-sm [&>button]:hidden"
            aria-describedby={undefined}
            role="dialog"
            aria-label={t('canvas.testRun.ariaLabel')}
          >
            <DialogHeader>
              <DialogTitle>{t('canvas.testRun.unsavedTitle')}</DialogTitle>
              <DialogDescription>
                {t('canvas.testRun.unsavedBody')}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                {t('canvas.testRun.cancel')}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => void handleRunAnyway()}
              >
                {t('canvas.testRun.testLastSave')}
              </Button>
              <Button
                type="button"
                onClick={() => void handleSaveAndRun()}
              >
                {t('canvas.testRun.saveAndRun')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
