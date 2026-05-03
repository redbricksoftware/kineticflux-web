import { useState } from 'react';
import { Play } from 'lucide-react';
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
  onSave?: () => Promise<void>;
  onStarted: (flowRunId: string) => void;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function RunButton({ flow, orgId, canExecute, dirty, onSave, onStarted }: Props): JSX.Element {
  const { runStatus } = useRunEventsContext();
  const mutation = useRunFlow(orgId, flow.flowId);
  const [dialogOpen, setDialogOpen] = useState(false);

  // Compute disabled state + tooltip
  const isInFlight = runStatus === 'running' || runStatus === 'queued';
  const disabled =
    !flow.isActive ||
    !canExecute ||
    isInFlight ||
    mutation.isPending;

  let title: string | undefined;
  if (!flow.isActive) {
    title = 'Flow is disabled — enable it to run.';
  } else if (!canExecute) {
    title = 'You do not have permission to run flows.';
  } else if (isInFlight) {
    title = 'A run is already in flight.';
  }

  async function executeRun(): Promise<void> {
    const result = await mutation.mutateAsync({ inputs: {} });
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
        <Play size={12} /> Run
      </button>

      {dialogOpen && (
        <Dialog open onOpenChange={(isOpen) => { if (!isOpen) setDialogOpen(false); }}>
          <DialogContent
            className="max-w-sm [&>button]:hidden"
            aria-describedby={undefined}
            role="dialog"
            aria-label="Save before running"
          >
            <DialogHeader>
              <DialogTitle>You have unsaved changes</DialogTitle>
              <DialogDescription>
                Save your edits before running, or run the last-saved version.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => void handleRunAnyway()}
              >
                Run anyway
              </Button>
              <Button
                type="button"
                onClick={() => void handleSaveAndRun()}
              >
                Save &amp; Run
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
