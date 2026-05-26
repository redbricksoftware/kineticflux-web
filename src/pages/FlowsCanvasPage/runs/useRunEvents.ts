import { useEffect, useRef, useState } from 'react';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import type { RunEvent, RunErrorSummary, VertexOutputSummary, VertexContentBlockEvent } from '@kineticflux/shared-dto/dist/runs/runEvent.dto';
import { useAuthStore } from '@/auth/authStore';
import { VERTEX_STATUS_BY_EVENT } from '@/lib/runStatus';
import type { RunStatus, VertexStatus } from './runStatus';

export interface LoopIterationProgress {
  current: number;
  total: number;
  finished: boolean;
}

export interface LogEntry {
  vertexId: string;
  level: 'debug' | 'info' | 'warn' | 'error';
  message: string;
  meta?: Record<string, unknown>;
  ts: number;
}

export interface RunEventsState {
  runStatus: RunStatus;
  vertexStatus: ReadonlyMap<string, VertexStatus>;
  vertexErrors: ReadonlyMap<string, RunErrorSummary>;
  vertexOutputSummaries: ReadonlyMap<string, VertexOutputSummary>;
  loopProgress: ReadonlyMap<string, LoopIterationProgress>;
  lastEventId: string | null;
  contentBlocks: VertexContentBlockEvent[];
  logs: LogEntry[];
}

const RUN_STATUS_BY_FINISH: Record<'SUCCEEDED' | 'FAILED' | 'TIMED_OUT' | 'CANCELLED', RunStatus> = {
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
  TIMED_OUT: 'timed_out',
  CANCELLED: 'cancelled',
};

const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';
const sseBase = (import.meta.env.VITE_SSE_GATEWAY_URL as string | undefined) || apiBase;

class RetriableError extends Error {}
class FatalError extends Error {}

export function useRunEvents(
  orgId: string,
  flowRunId: string | null,
  seedBuildingVertexId?: string | null,
): RunEventsState {
  const [state, setState] = useState<RunEventsState>({
    runStatus: 'idle',
    vertexStatus: new Map(),
    vertexErrors: new Map(),
    vertexOutputSummaries: new Map(),
    loopProgress: new Map(),
    lastEventId: null,
    contentBlocks: [],
    logs: [],
  });
  const abortRef = useRef<AbortController | null>(null);
  const lastEventIdRef = useRef<string | null>(null);

  useEffect(() => {
    // Reset on EVERY flowRunId transition (null→null, null→id, id→id', id→null).
    // Previously this only reset when going to null, so re-running a flow left
    // the prior run's vertexStatus / vertexErrors / vertexOutputSummaries on
    // screen until the new SSE stream's first event arrived — flashing stale
    // green/red borders that look like the new run already finished.
    abortRef.current?.abort();
    abortRef.current = null;
    lastEventIdRef.current = null;
    // Optimistic seed: when a partial run is kicked off from a per-vertex play
    // button, the caller passes the target vertex via `seedBuildingVertexId` so
    // the yellow building border paints on click — without it, a fast partial
    // run can finish before SSE attaches, both events arrive in one TCP chunk,
    // and React 19 batches the setStates so the intermediate 'building' state
    // never commits. Only honored when flowRunId is non-null.
    const initialVertexStatus = new Map<string, VertexStatus>();
    if (flowRunId && seedBuildingVertexId) {
      initialVertexStatus.set(seedBuildingVertexId, 'building');
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState({
      // Stay 'idle' until SSE confirms the actual run state. Optimistically
      // flipping to 'running' would cause the Stop button to flash on for
      // terminal runs the user navigated to (Stop hits /cancel → 409).
      runStatus: 'idle',
      vertexStatus: initialVertexStatus,
      vertexErrors: new Map(),
      vertexOutputSummaries: new Map(),
      loopProgress: new Map(),
      lastEventId: null,
      contentBlocks: [],
      logs: [],
    });

    if (!flowRunId) return;

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    const url = `${sseBase}/organizations/${orgId}/runs/${flowRunId}/events`;

    const handle = (parsed: RunEvent, evId: string | null) => {
      lastEventIdRef.current = evId ?? lastEventIdRef.current;
      setState((prev) => {
        // content-category events only accumulate into contentBlocks — no terminal-state
        // changes, no query invalidations. Preserves the existing rekeying behavior.
        if (parsed.type === 'vertex-content-block') {
          return {
            ...prev,
            contentBlocks: [...prev.contentBlocks, parsed],
            lastEventId: evId ?? prev.lastEventId,
          };
        }

        // Log events accumulate into the logs array for the LogPanel.
        if (parsed.type === 'log') {
          const entry: LogEntry = {
            vertexId: parsed.vertexId,
            level: parsed.level,
            message: parsed.message,
            meta: parsed.meta,
            ts: parsed.ts,
          };
          return {
            ...prev,
            logs: [...prev.logs, entry],
            lastEventId: evId ?? prev.lastEventId,
          };
        }
        if (parsed.type === 'log_truncated') {
          // Surface as a synthetic warning log so the user knows logs were dropped.
          const entry: LogEntry = {
            vertexId: parsed.vertexId,
            level: 'warn',
            message: `[${parsed.dropped} log entries truncated]`,
            ts: parsed.ts,
          };
          return {
            ...prev,
            logs: [...prev.logs, entry],
            lastEventId: evId ?? prev.lastEventId,
          };
        }

        const nextVertexStatus = new Map(prev.vertexStatus);
        const nextVertexErrors = new Map(prev.vertexErrors);
        const nextVertexOutputSummaries = new Map(prev.vertexOutputSummaries);
        const nextLoopProgress = new Map(prev.loopProgress);
        let nextRunStatus = prev.runStatus;
        if (parsed.type === 'run-started') {
          nextRunStatus = 'running';
        } else if (parsed.type === 'run-finished') {
          nextRunStatus = RUN_STATUS_BY_FINISH[parsed.status];
        } else if (parsed.type === 'loop-iteration-started') {
          const existing = nextLoopProgress.get(parsed.loopVertexId);
          nextLoopProgress.set(parsed.loopVertexId, {
            current: (existing?.current ?? 0) + 1,
            total: parsed.iterationTotal,
            finished: false,
          });
        } else if (parsed.type === 'loop-iteration-finished') {
          const existing = nextLoopProgress.get(parsed.loopVertexId);
          const current = existing?.current ?? 0;
          const total = parsed.iterationTotal;
          // Count finished by tracking via a side-channel: we use total to detect completion.
          // We need a finishedCount — store it in current as a running tally isn't enough.
          // Use a local accumulator pattern: finished is set when we've seen total finished events.
          // To avoid re-scanning all events, we compute finished inline using the finished count.
          // We store finishedCount in the existing entry. For the initial entry we derive it.
          const finishedCount = (existing as (LoopIterationProgress & { _finishedCount?: number }) | undefined)?._finishedCount ?? 0;
          const nextFinished = finishedCount + 1;
          const entry: LoopIterationProgress & { _finishedCount: number } = {
            current,
            total,
            finished: nextFinished >= total,
            _finishedCount: nextFinished,
          };
          nextLoopProgress.set(parsed.loopVertexId, entry);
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
          loopProgress: nextLoopProgress,
          lastEventId: evId ?? prev.lastEventId,
          contentBlocks: prev.contentBlocks,
          logs: prev.logs,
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
  }, [orgId, flowRunId, seedBuildingVertexId]);

  return state;
}

function buildHeaders(lastEventId: string | null): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'text/event-stream' };
  const token = useAuthStore.getState().accessToken;
  if (token) headers.Authorization = `Bearer ${token}`;
  if (lastEventId) headers['Last-Event-ID'] = lastEventId;
  return headers;
}
