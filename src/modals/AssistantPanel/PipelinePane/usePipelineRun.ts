import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RunEvent, RunErrorSummary } from '@kineticflux/shared-dto/runs/runEvent.dto';
import { authenticatedFetchEventSource } from '@/api/sse/authenticatedFetchEventSource';
import { useAssistantStore } from '@/stores/assistantStore';
import { useRunFlow } from '@/api/flows/useRunFlow';
import { VERTEX_STATUS_BY_EVENT } from '@/lib/runStatus';
import type { VertexStatus, RunStatus } from '@/pages/FlowsCanvasPage/runs/runStatus';
import type { PipelineRunContextValue } from './PipelineRunContext';

const RUN_STATUS_BY_FINISH: Record<'SUCCEEDED' | 'FAILED' | 'TIMED_OUT' | 'CANCELLED', RunStatus> = {
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
  TIMED_OUT: 'timed_out',
  CANCELLED: 'cancelled',
};

const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';
const sseBase = (import.meta.env.VITE_SSE_GATEWAY_URL as string | undefined) || apiBase;

interface State {
  runStatus: RunStatus;
  vertexStatus: ReadonlyMap<string, VertexStatus>;
  vertexError: ReadonlyMap<string, RunErrorSummary>;
  vertexStartTs: ReadonlyMap<string, number>;
  vertexDurationMs: ReadonlyMap<string, number>;
}

const INITIAL: State = {
  runStatus: 'idle',
  vertexStatus: new Map(),
  vertexError: new Map(),
  vertexStartTs: new Map(),
  vertexDurationMs: new Map(),
};

/**
 * Drives the PipelinePane test-run lifecycle:
 *   - subscribes to the run-events SSE stream for `assistantStore.testRunId`
 *   - reduces per-vertex status + error + duration into Maps
 *   - exposes `kickOff(inputsJson)` which POSTs a run and writes the
 *     resulting flowRunId back into `assistantStore.testRunId`
 *
 * Each render produces an immutable State snapshot, so consumers comparing
 * by reference re-render correctly. Modeled after useRunEvents (same SSE
 * + auth handling) but adds per-vertex duration tracking.
 */
export function usePipelineRun(orgId: string, flowId: string): PipelineRunContextValue {
  const testRunId = useAssistantStore((s) => s.testRunId);
  const setTestRunId = useAssistantStore((s) => s.setTestRunId);
  const runFlow = useRunFlow(orgId, flowId);
  const [state, setState] = useState<State>(INITIAL);
  // Latest delivered event id, held in a ref so the wrapper's getLastEventId()
  // always resumes from the NEWEST cursor — including across a fresh effect run
  // (a re-test of the same run) — rather than the snapshot captured at first
  // connect. Mirrors useRunEvents' lastEventIdRef pattern.
  const lastEventIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!testRunId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setState(INITIAL);
      return;
    }

    // Fresh state at the start of each run so a re-test doesn't show stale
    // borders from the prior run. Matches the reset pattern in useRunEvents.
    setState({
      runStatus: 'running',
      vertexStatus: new Map(),
      vertexError: new Map(),
      vertexStartTs: new Map(),
      vertexDurationMs: new Map(),
    });

    const ctrl = new AbortController();
    const url = `${sseBase}/organizations/${orgId}/runs/${testRunId}/events`;
    // New run → fresh cursor. A prior run's id must not seed this stream.
    lastEventIdRef.current = null;

    const handle = (parsed: RunEvent) => {
      setState((prev) => {
        const vertexStatus = new Map(prev.vertexStatus);
        const vertexError = new Map(prev.vertexError);
        const vertexStartTs = new Map(prev.vertexStartTs);
        const vertexDurationMs = new Map(prev.vertexDurationMs);
        let runStatus = prev.runStatus;
        if (parsed.type === 'run-started') {
          runStatus = 'running';
        } else if (parsed.type === 'run-finished') {
          runStatus = RUN_STATUS_BY_FINISH[parsed.status];
        } else if ('vertexId' in parsed) {
          const vs = VERTEX_STATUS_BY_EVENT[parsed.type];
          if (vs) vertexStatus.set(parsed.vertexId, vs);
          if (parsed.type === 'vertex-started') {
            const t = Date.parse(parsed.ts);
            if (Number.isFinite(t)) vertexStartTs.set(parsed.vertexId, t);
          }
          if (
            parsed.type === 'vertex-built' ||
            parsed.type === 'vertex-failed' ||
            parsed.type === 'vertex-failed-handled' ||
            parsed.type === 'vertex-cancelled' ||
            parsed.type === 'vertex-skipped'
          ) {
            const startTs = vertexStartTs.get(parsed.vertexId);
            const endTs = Date.parse(parsed.ts);
            if (startTs != null && Number.isFinite(endTs)) {
              vertexDurationMs.set(parsed.vertexId, endTs - startTs);
            }
          }
          if (parsed.type === 'vertex-failed' || parsed.type === 'vertex-failed-handled') {
            vertexError.set(parsed.vertexId, parsed.error);
          }
        }
        return { runStatus, vertexStatus, vertexError, vertexStartTs, vertexDurationMs };
      });
    };

    const start = async () => {
      try {
        await authenticatedFetchEventSource(url, {
          signal: ctrl.signal,
          openWhenHidden: true,
          getLastEventId: () => lastEventIdRef.current,
          onmessage(ev) {
            if (!ev.event || !ev.data) return;
            try {
              const parsed = JSON.parse(ev.data) as RunEvent;
              lastEventIdRef.current = ev.id || lastEventIdRef.current;
              handle(parsed);
            } catch {
              // ignore malformed frames
            }
          },
          // web-16-F2: authenticatedFetchEventSource re-throws FatalError itself
          // before invoking the caller's onerror, so this guard is unreachable
          // dead code. The wrapper owns FatalError propagation; errors that reach
          // here are transient (network) and are silently swallowed per the catch
          // below — that's intentional for a background streaming connection.
          onerror(_err) {
            // No-op: FatalError is handled by the wrapper; transient errors are
            // swallowed and the stream tears down (final catch handles cleanup).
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
  }, [orgId, testRunId]);

  const kickOff = useCallback(
    async (inputsJson: string): Promise<string> => {
      let parsed: Record<string, unknown>;
      try {
        const v: unknown = JSON.parse(inputsJson || '{}');
        if (v === null || typeof v !== 'object' || Array.isArray(v)) {
          throw new Error('invalid-json');
        }
        parsed = v as Record<string, unknown>;
      } catch {
        throw new Error('invalid-json');
      }
      const result = await runFlow.mutateAsync({ inputs: parsed, mode: 'test' });
      setTestRunId(result.flowRunId);
      return result.flowRunId;
    },
    [runFlow, setTestRunId],
  );

  const value = useMemo<PipelineRunContextValue>(
    () => ({
      testRunId,
      runStatus: state.runStatus,
      isInFlight: state.runStatus === 'running' || runFlow.isPending,
      vertexStatus: state.vertexStatus,
      vertexError: state.vertexError,
      vertexDurationMs: state.vertexDurationMs,
      kickOff,
    }),
    [testRunId, state, runFlow.isPending, kickOff],
  );

  return value;
}
