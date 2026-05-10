import type { RunEvent } from '@kineticflux/shared-dto/dist/runs/runEvent.dto';
import type { SSEStatus } from '../hooks/useTestRunSSE';

interface Props {
  status: SSEStatus;
  events: RunEvent[];
  orgId: string | null;
  runId: string | null;
}

function isTerminal(event: RunEvent): boolean {
  return event.type === 'run-finished';
}

export function RunStatusStrip({ status, events, orgId, runId }: Props) {
  const last = events[events.length - 1];
  const terminal = events.find(isTerminal);

  return (
    <div className="rounded border border-zinc-200 p-2 text-xs text-zinc-700">
      <div>
        <span className="font-medium">SSE status:</span> {status}
      </div>
      <div className="mt-1 truncate">
        <span className="font-medium">Last event:</span>{' '}
        {last ? `${last.type} @ ${last.ts}` : '—'}
      </div>
      {terminal && orgId && runId && (
        <a
          href={`/organizations/${encodeURIComponent(orgId)}/runs/${encodeURIComponent(runId)}/inspect`}
          className="mt-1 block text-emerald-700 underline"
        >
          View full logs →
        </a>
      )}
    </div>
  );
}
