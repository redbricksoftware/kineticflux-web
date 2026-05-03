import { useState } from 'react';
import { Square } from 'lucide-react';
import { useRunEventsContext } from './runs/RunEventsContext';
import { cancelRun } from '@/api/runs';

interface StopButtonProps {
  activeFlowRunId: string | null;
  orgId: string;
}

export function StopButton({ activeFlowRunId, orgId }: StopButtonProps) {
  const { runStatus } = useRunEventsContext();
  const [pending, setPending] = useState(false);

  if (!activeFlowRunId || runStatus !== 'running') return null;

  return (
    <button
      type="button"
      onClick={async () => {
        setPending(true);
        try {
          await cancelRun(orgId, activeFlowRunId);
        } finally {
          setPending(false);
        }
      }}
      disabled={pending}
      data-testid="stop-button"
      className="absolute top-3 right-24 z-10 inline-flex items-center gap-1 rounded bg-red-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
    >
      <Square size={12} /> Stop
    </button>
  );
}
