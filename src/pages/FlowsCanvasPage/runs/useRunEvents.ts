import { useEffect, useRef, useState } from 'react';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import type { RunEvent, RunErrorSummary, VertexOutputSummary } from '@kineticflux/shared-dto/dist/runs/runEvent.dto';
import { useAuthStore } from '@/auth/authStore';
import type { RunStatus, VertexStatus } from './runStatus';

export interface RunEventsState {
  runStatus: RunStatus;
  vertexStatus: ReadonlyMap<string, VertexStatus>;
  vertexErrors: ReadonlyMap<string, RunErrorSummary>;
  vertexOutputSummaries: ReadonlyMap<string, VertexOutputSummary>;
  lastEventId: string | null;
}

const VERTEX_STATUS_BY_EVENT: Partial<Record<RunEvent['type'], VertexStatus>> = {
  'vertex-started': 'building',
  'vertex-built': 'built',
  'vertex-failed': 'failed',
  'vertex-failed-handled': 'failed-handled',
  'vertex-cancelled': 'cancelled',
  'vertex-skipped': 'skipped',
};

const RUN_STATUS_BY_FINISH: Record<'SUCCEEDED' | 'FAILED' | 'TIMED_OUT' | 'CANCELLED', RunStatus> = {
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
  TIMED_OUT: 'timed_out',
  CANCELLED: 'cancelled',
};

const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

class RetriableError extends Error {}
class FatalError extends Error {}

export function useRunEvents(orgId: string, flowRunId: string | null): RunEventsState {
  const [state, setState] = useState<RunEventsState>({
    runStatus: 'idle',
    vertexStatus: new Map(),
    vertexErrors: new Map(),
    vertexOutputSummaries: new Map(),
    lastEventId: null,
  });
  const abortRef = useRef<AbortController | null>(null);
  const lastEventIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!flowRunId) {
      abortRef.current?.abort();
      abortRef.current = null;
      lastEventIdRef.current = null;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setState({
        runStatus: 'idle',
        vertexStatus: new Map(),
        vertexErrors: new Map(),
        vertexOutputSummaries: new Map(),
        lastEventId: null,
      });
      return;
    }

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    lastEventIdRef.current = null;

    const url = `${apiBase}/organizations/${orgId}/runs/${flowRunId}/events`;

    const handle = (parsed: RunEvent, evId: string | null) => {
      lastEventIdRef.current = evId ?? lastEventIdRef.current;
      setState((prev) => {
        const nextVertexStatus = new Map(prev.vertexStatus);
        const nextVertexErrors = new Map(prev.vertexErrors);
        const nextVertexOutputSummaries = new Map(prev.vertexOutputSummaries);
        let nextRunStatus = prev.runStatus;
        if (parsed.type === 'run-started') {
          nextRunStatus = 'running';
        } else if (parsed.type === 'run-finished') {
          nextRunStatus = RUN_STATUS_BY_FINISH[parsed.status];
        } else if ('vertexId' in parsed) {
          const vs = VERTEX_STATUS_BY_EVENT[parsed.type];
          if (vs) nextVertexStatus.set(parsed.vertexId, vs);
          if (parsed.type === 'vertex-failed' || parsed.type === 'vertex-failed-handled') {
            nextVertexErrors.set(parsed.vertexId, parsed.error);
          }
          if (parsed.type === 'vertex-built' && parsed.outputSummary) {
            nextVertexOutputSummaries.set(parsed.vertexId, parsed.outputSummary);
          }
        }
        return {
          runStatus: nextRunStatus,
          vertexStatus: nextVertexStatus,
          vertexErrors: nextVertexErrors,
          vertexOutputSummaries: nextVertexOutputSummaries,
          lastEventId: evId ?? prev.lastEventId,
        };
      });
    };

    const start = async () => {
      try {
        await fetchEventSource(url, {
          signal: ctrl.signal,
          // Keep the stream open when the tab loses focus — runs may complete
          // while the user looks elsewhere; native EventSource does this too.
          openWhenHidden: true,
          headers: buildHeaders(lastEventIdRef.current),
          async onopen(res) {
            if (res.ok && res.headers.get('content-type')?.startsWith('text/event-stream')) return;
            if (res.status === 401) {
              // Trigger token refresh; throw RetriableError so library reconnects
              // with the fresh Authorization header from buildHeaders().
              await useAuthStore.getState().refreshAccessToken();
              throw new RetriableError(`auth refreshed, retry`);
            }
            if (res.status >= 400 && res.status < 500) {
              throw new FatalError(`SSE rejected: ${res.status}`);
            }
            throw new RetriableError(`SSE non-OK: ${res.status}`);
          },
          onmessage(ev) {
            if (!ev.event || !ev.data) return;
            try {
              const parsed = JSON.parse(ev.data) as RunEvent;
              handle(parsed, ev.id || null);
            } catch {
              // ignore malformed frames
            }
          },
          onerror(err) {
            if (err instanceof FatalError) throw err;
            // anything else: let library reconnect after default backoff
          },
        });
      } catch {
        // FatalError or aborted — drop silently; UI keeps last known state.
      }
    };
    void start();

    return () => {
      ctrl.abort();
    };
  }, [orgId, flowRunId]);

  return state;
}

function buildHeaders(lastEventId: string | null): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'text/event-stream' };
  const token = useAuthStore.getState().accessToken;
  if (token) headers.Authorization = `Bearer ${token}`;
  if (lastEventId) headers['Last-Event-ID'] = lastEventId;
  return headers;
}
