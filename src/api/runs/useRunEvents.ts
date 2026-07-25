import { useEffect, useRef, useState } from 'react';
import type { RunEvent, RunErrorSummary, VertexOutputSummary, VertexContentBlockEvent } from '@kineticflux/shared-dto/runs/runEvent.dto';
import { authenticatedFetchEventSource, FatalError } from '@/api/sse/authenticatedFetchEventSource';
import { VERTEX_STATUS_BY_EVENT } from '@/lib/runStatus';
import type { RunStatus, VertexStatus } from '@/lib/runStatus';

export interface LoopIterationProgress {
  current: number;
  total: number;
  finished: boolean;
}

export interface LogEntry {
  vertexId: string;
  level: 'debug' | 'info' | 'warn' | 'error';
  /**
   * Discriminator for the two entry kinds that live in the same ring buffer:
   *   - `'log'` (or absent): a regular runtime log line — render `message`.
   *   - `'truncation'`: a server-side truncation marker — render via
   *     `t('run.logs.truncated', { count: dropped })` at the render boundary
   *     so no English string is baked into the state. `dropped` carries the
   *     count from the server-emitted `log_truncated` event.
   */
  kind?: 'log' | 'truncation';
  /** Present only when `kind === 'truncation'`. */
  dropped?: number;
  message: string;
  meta?: Record<string, unknown>;
  ts: number;
  /** Monotonic sequence counter assigned by appendLogCapped — ensures React
   *  list keys are unique even for entries with identical ts + vertexId. */
  seq: number;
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

/**
 * Hard caps on the SSE-driven accumulator arrays. A long LLM run can stream
 * thousands of `log` and `vertex-content-block` events; without a bound the
 * arrays grow unbounded, ballooning heap and re-render-storming every
 * RunEventsContext consumer (each append is also an O(n) spread). Both arrays
 * are kept as drop-oldest ring buffers: once at capacity, the oldest entry is
 * shed as a new one arrives. `MAX_CONTENT_BLOCKS` is the higher cap because
 * live LLM streaming emits one block per token-delta. The svc already caps
 * server-side logs (it emits `log_truncated`); this is the browser-side mirror.
 */
export const MAX_LOG_ENTRIES = 2000;
export const MAX_CONTENT_BLOCKS = 5000;

/** Append to a drop-oldest ring buffer: shed the oldest entry once at `max`. */
function appendCapped<T>(arr: readonly T[], entry: T, max: number): T[] {
  return arr.length >= max ? [...arr.slice(1), entry] : [...arr, entry];
}

/** Module-level monotonic counter for collision-free LogEntry list keys.
 *  Resets on page reload, which is acceptable — keys only need to be unique
 *  within the current mount. */
let logSeqCounter = 0;

/**
 * Append to the log ring buffer while pinning `log_truncated` markers.
 *
 * When the buffer is full, the oldest entry whose `kind` is NOT `'truncation'`
 * is evicted first; truncation markers are structurally protected and survive
 * rotation so the "logs truncated" indicator always remains visible.
 *
 * If every entry in the buffer is a truncation marker (degenerate case), falls
 * back to normal ring-drop so the buffer cannot lock up.
 *
 * Stamps a monotonic `seq` on each entry so React list keys remain unique even
 * when multiple entries share the same `ts` and `vertexId` (e.g. LLM runs that
 * emit dozens of log lines per millisecond).
 */
function appendLogCapped(arr: readonly LogEntry[], entry: LogEntry, max: number): LogEntry[] {
  const stamped: LogEntry = { ...entry, seq: logSeqCounter++ };
  if (arr.length < max) return [...arr, stamped];
  // Find the oldest non-truncation entry to evict — structural check, no strings.
  const evictIdx = arr.findIndex((e) => e.kind !== 'truncation');
  if (evictIdx === -1) {
    // All entries are truncation markers — fall back to normal ring eviction.
    return [...arr.slice(1), stamped];
  }
  return [...arr.slice(0, evictIdx), ...arr.slice(evictIdx + 1), stamped];
}

const RUN_STATUS_BY_FINISH: Record<'SUCCEEDED' | 'FAILED' | 'TIMED_OUT' | 'CANCELLED', RunStatus> = {
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
  TIMED_OUT: 'timed_out',
  CANCELLED: 'cancelled',
};

const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';
const sseBase = (import.meta.env.VITE_SSE_GATEWAY_URL as string | undefined) || apiBase;

export function useRunEvents(
  orgId: string,
  flowRunId: string | null,
  seedBuildingVertexId?: string | null,
  // WEB-PERF-009: 'vertex-content-block' events fire at high frequency during
  // LLM streaming (roughly one per token/chunk). Accumulating them into state
  // gives every consumer of this hook's return value a new object reference
  // on each event, re-rendering all of them — pure churn for a caller that
  // never reads contentBlocks (e.g. the canvas's RunEventsProvider; see
  // RunEventsContext.tsx). Callers that DO need it (useRunStepsTrace, for the
  // run inspector's live step trace) keep the default.
  trackContentBlocks = true,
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
  // Latest seed, read by the stream-lifecycle effect at reset time WITHOUT
  // making that effect depend on the seed (a seed change must not abort +
  // reconnect the live stream).
  const seedRef = useRef<string | null | undefined>(seedBuildingVertexId);
  useEffect(() => {
    seedRef.current = seedBuildingVertexId;
  }, [seedBuildingVertexId]);
  // Same rationale as seedRef: read at event-handling time without keying
  // the stream-lifecycle effect on it.
  const trackContentBlocksRef = useRef(trackContentBlocks);
  useEffect(() => {
    trackContentBlocksRef.current = trackContentBlocks;
  }, [trackContentBlocks]);

  // Stream lifecycle: keyed ONLY on [orgId, flowRunId]. A change in
  // seedBuildingVertexId must not tear down and re-open the stream.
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
    // never commits. Only honored when flowRunId is non-null. Read from the ref
    // so the seed at run-start is applied without keying this effect on it.
    const initialVertexStatus = new Map<string, VertexStatus>();
    if (flowRunId && seedRef.current) {
      initialVertexStatus.set(seedRef.current, 'building');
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
          // WEB-PERF-009: skip the state update entirely when nobody reads
          // contentBlocks — these events fire at high frequency during LLM
          // streaming, and every consumer of this hook would otherwise
          // re-render on each one for no reason.
          if (!trackContentBlocksRef.current) return prev;
          return {
            ...prev,
            // Drop-oldest ring buffer — see MAX_CONTENT_BLOCKS.
            contentBlocks: appendCapped(prev.contentBlocks, parsed, MAX_CONTENT_BLOCKS),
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
            seq: 0, // appendLogCapped stamps the real seq
          };
          return {
            ...prev,
            // Protected ring buffer — marker entry (log_truncated) is never evicted.
            logs: appendLogCapped(prev.logs, entry, MAX_LOG_ENTRIES),
            lastEventId: evId ?? prev.lastEventId,
          };
        }
        if (parsed.type === 'log_truncated') {
          // Store as a structural truncation marker — no English string baked in.
          // LogPanel renders this via t('run.logs.truncated', { count: dropped })
          // at the render boundary, keeping the SSE reducer locale-free.
          const entry: LogEntry = {
            kind: 'truncation',
            dropped: parsed.dropped,
            vertexId: parsed.vertexId,
            level: 'warn',
            // message is left empty; LogPanel uses `dropped` + i18n key instead.
            message: '',
            ts: parsed.ts,
            seq: 0, // appendLogCapped stamps the real seq
          };
          return {
            ...prev,
            // Protected ring buffer — this is the marker entry that must survive rotation.
            logs: appendLogCapped(prev.logs, entry, MAX_LOG_ENTRIES),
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
          const existing = nextLoopProgress.get(parsed.loopVertexId) as
            | (LoopIterationProgress & { _finishedCount?: number })
            | undefined;
          // Preserve the running finished tally — a new iteration starting must
          // not zero out how many iterations have already completed, or the
          // loop badge can never reach 'finished'.
          const finishedCount = existing?._finishedCount ?? 0;
          const entry: LoopIterationProgress & { _finishedCount: number } = {
            current: (existing?.current ?? 0) + 1,
            total: parsed.iterationTotal,
            finished: finishedCount >= parsed.iterationTotal,
            _finishedCount: finishedCount,
          };
          nextLoopProgress.set(parsed.loopVertexId, entry);
        } else if (parsed.type === 'loop-iteration-finished') {
          const existing = nextLoopProgress.get(parsed.loopVertexId);
          const current = existing?.current ?? 0;
          const total = parsed.iterationTotal;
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
          // WEB-ARCH-002: a skip whose reason is 'reused-from-prior-run' is
          // a CACHE HIT, not a real skip — on a partial rerun the operator
          // needs to tell "this vertex's output was reused" apart from
          // "this vertex genuinely didn't execute" (upstream failure/
          // cancellation/untaken branch, which stay the generic gray
          // 'skipped'). VERTEX_STATUS_BY_EVENT can't express this split — it
          // keys purely on event `type`, and this depends on `reason`.
          const vs = parsed.type === 'vertex-skipped' && parsed.reason === 'reused-from-prior-run'
            ? 'cached'
            : VERTEX_STATUS_BY_EVENT[parsed.type];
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
        // The shared wrapper refreshes the access token on 401 and mutates the
        // headers object in place so the retry carries the fresh Bearer (the
        // old inline path re-snapshotted a stale token and 401-looped). It also
        // re-reads getLastEventId() on every reconnect so we resume from the
        // newest event, not the cursor captured at first connect.
        await authenticatedFetchEventSource(url, {
          signal: ctrl.signal,
          getLastEventId: () => lastEventIdRef.current,
          // Do NOT reconnect after the server closes the stream (e.g. on run
          // completion). The default is already false; this is explicit to guard
          // against a future default change silently restarting terminal streams.
          reconnectOnClose: false,
          onmessage(ev) {
            // Per the kineticflux SSE wire-format rule: the event type lives
            // ONLY inside the data payload (data.type). The `ev.event` field
            // (the SSE `event:` line) is optional and must not gate processing.
            if (!ev.data) return;
            try {
              const parsed = JSON.parse(ev.data) as RunEvent;
              handle(parsed, ev.id || null);
            } catch {
              // ignore malformed frames
            }
          },
          onerror(err) {
            if (err instanceof FatalError) throw err;
            // anything else: let authenticatedFetchEventSource reconnect after
            // its own real capped exponential backoff (WEB-QUAL-006) — a
            // persistent 401 also gives up as FatalError after
            // MAX_CONSECUTIVE_AUTH_RETRIES cycles instead of looping forever
            // (WEB-SEC-002), caught by the outer try/catch below.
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

  // Seed application: keyed on [seedBuildingVertexId]. Paints the optimistic
  // 'building' border for a newly-targeted vertex on already-received state
  // WITHOUT restarting the stream. Only meaningful while a run is attached and
  // the target has not yet had a real status delivered by SSE.
  useEffect(() => {
    if (!flowRunId || !seedBuildingVertexId) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState((prev) => {
      if (prev.vertexStatus.has(seedBuildingVertexId)) return prev;
      const vertexStatus = new Map(prev.vertexStatus);
      vertexStatus.set(seedBuildingVertexId, 'building');
      return { ...prev, vertexStatus };
    });
    // Depend on flowRunId too: it gates the early-return, so a run change must
    // be able to re-evaluate the seed. Re-running on a run change is idempotent
    // — the stream-lifecycle effect (keyed on [orgId, flowRunId]) runs first and
    // resets state, and the `prev.vertexStatus.has(...)` guard above no-ops a
    // duplicate seed — so this stays correct without restarting the stream.
  }, [flowRunId, seedBuildingVertexId]);

  return state;
}
