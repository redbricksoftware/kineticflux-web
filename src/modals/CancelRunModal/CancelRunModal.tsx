import { useState } from 'react';
import type { AxiosError } from 'axios';
import { useCancelRun } from '@/api/runs/useCancelRun';

interface Props {
  open: boolean;
  organizationId: string;
  flowRunId: string;
  flowName: string;
  onClose: () => void;
  onCancelled?: () => void;
}

export function CancelRunModal({ open, organizationId, flowRunId, flowName, onClose, onCancelled }: Props) {
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const cancel = useCancelRun(organizationId);

  if (!open) return null;

  async function handleConfirm() {
    setErrorMsg(null);
    try {
      await cancel.mutateAsync(flowRunId);
      onCancelled?.();
      onClose();
    } catch (err) {
      const ax = err as AxiosError<{ message?: string; code?: string }>;
      const code = ax.response?.data?.code;
      const fallback =
        code === 'RUN_NOT_CANCELLABLE'
          ? 'This run has already finished and cannot be cancelled.'
          : ax.response?.data?.message ?? ax.message ?? 'Failed to cancel run.';
      setErrorMsg(fallback);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-run-modal-title"
    >
      <div className="w-full max-w-md rounded-lg bg-background p-5 shadow-lg">
        <h2 id="cancel-run-modal-title" className="mb-2 text-lg font-semibold">
          Cancel run?
        </h2>
        <p className="mb-4 text-sm text-muted-fg">
          Cancel run for <span className="font-medium text-fg">{flowName}</span>? Queued work will be discarded; running work will be interrupted.
        </p>

        {errorMsg && (
          <p role="alert" className="mb-3 rounded bg-red-50 px-2 py-1 text-sm text-red-900">
            {errorMsg}
          </p>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={cancel.isPending}
            className="rounded-md border border-border bg-background px-3 py-1.5 text-sm hover:bg-accent disabled:opacity-50"
          >
            Keep running
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={cancel.isPending}
            className="rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
          >
            {cancel.isPending ? 'Cancelling…' : 'Cancel run'}
          </button>
        </div>
      </div>
    </div>
  );
}
