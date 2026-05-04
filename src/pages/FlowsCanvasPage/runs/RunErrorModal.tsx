import { useRunError } from '@/api/runs/useRunError';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useRunEventsContext } from './RunEventsContext';
import { JsonTree } from './JsonTree';

interface Props {
  orgId: string;
  flowRunId: string;
  onClose: () => void;
  onJumpToVertex: (vertexId: string) => void;
}

export function RunErrorModal({ orgId, flowRunId, onClose, onJumpToVertex }: Props) {
  const { runStatus } = useRunEventsContext();
  const { data, isLoading, isError, refetch } = useRunError({
    orgId,
    flowRunId,
    runStatus,
    enabled: true,
  });
  const err = data?.error;
  return (
    <Dialog open onOpenChange={(isOpen) => { if (!isOpen) onClose(); }}>
      <DialogContent
        className="w-[640px] max-w-[640px] max-h-[80vh] overflow-auto p-4"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle className="text-sm">Run error</DialogTitle>
        </DialogHeader>
        {isLoading && <div className="mt-3 text-sm text-zinc-500">Loading…</div>}
        {isError && (
          <div role="alert" className="mt-3 flex items-center justify-between rounded bg-amber-50 p-2 text-sm text-amber-900">
            <span>Failed to load error.</span>
            <button type="button" onClick={() => void refetch()} className="underline">Retry</button>
          </div>
        )}
        {err && (
          <>
            <div className="mt-3">
              <JsonTree value={err} rootLabel="FlowRuns.error" />
            </div>
            {err.details?.vertexId && (
              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  onClick={() => onJumpToVertex(err.details!.vertexId!)}
                  className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
                >
                  Jump to failing vertex
                </button>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
