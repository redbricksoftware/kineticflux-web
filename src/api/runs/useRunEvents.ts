import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { RunEvent, RunErrorSummary, VertexOutputSummary, VertexContentBlockEvent } from '@kineticflux/shared-dto/runs/runEvent.dto';
import { RunStatusENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { VertexResultStatusENUM } from '@kineticflux/shared-dto/enums/flowRunVertexResult.enum';
import { authenticatedFetchEventSource, FatalError } from '@/api/sse/authenticatedFetchEventSource';
import type { SSEStatus } from '@/api/sse/useAuthenticatedSSE';
import { useRun } from '@/api/runs/useRun';
import { useVertexResults } from '@/api/runs/useVertexResults';
import { VERTEX_STATUS_BY_EVENT, CANVAS_TERMINAL_RUN_STATUSES } from '@/lib/runStatus';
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
  /** The size of the whole entry, when svc sent only a part of it to the live view. Nothing keeps the rest. */
  shortenedFromBytes?: number;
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
  /**
   * RES-WEB-3a: the live SSE stream's own health, sourced from
   * authenticatedFetchEventSource's onConnected/onerror/onclose callbacks —
   * the same vocabulary useAuthenticatedSSE already exposes for the admin
   * Template-Editor's RunStatusStrip. Consumers (CanvasToolbarPill) use this
   * to render a "reconnecting…" affordance instead of silently freezing
   * vertex border colors on a gateway outage.
   */
  connectionStatus: SSEStatus;
}

/** With how long each finished step took. */
export interface TimedRunEventsState extends RunEventsState {
  vertexDurationMs: ReadonlyMap<string, number>;
}

/** When a step started, for its duration. */
interface State extends TimedRunEventsState {
  startedAtMs: ReadonlyMap<string, number>;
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
  const len = arr.length;
  if (len < max) {
    const next = arr.slice();
    next.push(entry);
    return next;
  }
  const next = arr.slice(len - max + 1);
  next.push(entry);
  return next;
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
  if (arr.length < max) {
    const next = arr.slice();
    next.push(stamped);
    return next;
  }
  // Find the oldest non-truncation entry to evict — structural check, no strings.
  const evictIdx = arr.findIndex((e) => e.kind !== 'truncation');
  if (evictIdx === -1) {
    // All entries are truncation markers — fall back to normal ring eviction.
    const next = arr.slice(1);
    next.push(stamped);
    return next;
  }
  const next = arr.slice();
  next.splice(evictIdx, 1);
  next.push(stamped);
  return next;
}

const RUN_STATUS_BY_FINISH: Record<'SUCCEEDED' | 'FAILED' | 'TIMED_OUT' | 'CANCELLED', RunStatus> = {
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
  TIMED_OUT: 'timed_out',
  CANCELLED: 'cancelled',
};

// RES-WEB-3b: REST resync fallback — how often to poll while the SSE stream
// is unhealthy/disconnected and the run is still non-terminal.
const RESYNC_POLL_MS = 4000;

/**
 * How long it goes on asking after a stream has opened (web-005-01). The gateway repeats
 * nothing, so what happened before that, or while the stream was broken, comes only from
 * REST. svc writes it down a moment after the event, so one answer is not enough.
 */
const CATCH_UP_MS = 10_000;

// Full-coverage server RunStatusENUM -> client RunStatus, exhaustive by
// construction (a new enum member fails to typecheck here). Distinct from
// RUN_STATUS_BY_FINISH above, which only covers the run-finished SSE event's
// terminal subset — the REST resync path can also observe QUEUED/RUNNING
// (e.g. it discovers the run before any SSE run-started event ever arrives).
const RUN_STATUS_FROM_SERVER: Record<RunStatusENUM, RunStatus> = {
  [RunStatusENUM.QUEUED]: 'running',
  [RunStatusENUM.RUNNING]: 'running',
  [RunStatusENUM.SUCCEEDED]: 'succeeded',
  [RunStatusENUM.FAILED]: 'failed',
  [RunStatusENUM.TIMED_OUT]: 'timed_out',
  [RunStatusENUM.CANCELLED]: 'cancelled',
};

/**
 * Row status (`VertexResultStatusENUM`, the server vocabulary) → the
 * browser-side `VertexStatus` vocabulary used by vertexStatus. Mirrors
 * RunSnapshotInspectorPanel.tsx's VERTEX_STATUS_KEY (not shared — that file's
 * own comment notes it isn't exported, so this duplicates the same small
 * table rather than introducing a new shared module for it). TIMED_OUT has no
 * member in the browser-side vocabulary (VERTEX_STATUSES in runStatus.ts) —
 * same gap as that file, not a new one introduced here.
 */
export const VERTEX_STATUS_FROM_SERVER: Record<VertexResultStatusENUM, VertexStatus | undefined> = {
  [VertexResultStatusENUM.PENDING]: 'pending',
  [VertexResultStatusENUM.BUILDING]: 'building',
  [VertexResultStatusENUM.BUILT]: 'built',
  [VertexResultStatusENUM.FAILED]: 'failed',
  [VertexResultStatusENUM.FAILED_HANDLED]: 'failed-handled',
  [VertexResultStatusENUM.CANCELLED]: 'cancelled',
  [VertexResultStatusENUM.SKIPPED]: 'skipped',
  [VertexResultStatusENUM.CACHED]: 'cached',
  [VertexResultStatusENUM.TIMED_OUT]: undefined,
};

/**
 * Client-side vertex statuses that represent a FINAL, SSE-confirmed outcome.
 * REST resync must never regress one of these back to 'pending'/'building' —
 * SSE is authoritative once it has delivered a status for a vertex; REST only
 * fills the gap for vertices SSE hasn't reported (or the stream missed).
 */
const CLIENT_VERTEX_TERMINAL_STATUSES: ReadonlySet<VertexStatus> = new Set([
  'built', 'failed', 'failed-handled', 'cancelled', 'skipped', 'cached',
]);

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
): TimedRunEventsState {
  const [state, setState] = useState<State>({
    runStatus: 'idle',
    vertexStatus: new Map(),
    vertexErrors: new Map(),
    vertexOutputSummaries: new Map(),
    loopProgress: new Map(),
    startedAtMs: new Map(),
    vertexDurationMs: new Map(),
    lastEventId: null,
    contentBlocks: [],
    logs: [],
    connectionStatus: 'connecting',
  });
  // Whether what was missed before the stream opened has been asked for.
  const [caughtUp, setCaughtUp] = useState(false);
  // Whether the stream told of the end. Then it has told of what came before too.
  const [endStreamed, setEndStreamed] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const lastEventIdRef = useRef<string | null>(null);
  // Whether the run is over, for the stream: it is not opened again then.
  const endedRef = useRef(false);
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
      startedAtMs: new Map(),
      vertexDurationMs: new Map(),
      lastEventId: null,
      contentBlocks: [],
      logs: [],
      connectionStatus: 'connecting',
    });

    setEndStreamed(false);
    endedRef.current = false;

    if (!flowRunId) return;

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    const url = `${sseBase}/organizations/${orgId}/runs/${flowRunId}/events`;

    const handle = (parsed: RunEvent, evId: string | null) => {
      lastEventIdRef.current = evId ?? lastEventIdRef.current;
      if (parsed.type === 'run-finished') {
        endedRef.current = true;
        setEndStreamed(true);
      }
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
            ...(parsed.shortened && { shortenedFromBytes: parsed.shortened.originalBytes }),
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

        let nextVertexStatus = prev.vertexStatus;
        let nextVertexErrors = prev.vertexErrors;
        let nextVertexOutputSummaries = prev.vertexOutputSummaries;
        let nextLoopProgress = prev.loopProgress;
        let startedAtMs = prev.startedAtMs;
        let vertexDurationMs = prev.vertexDurationMs;
        let nextRunStatus = prev.runStatus;
        if (parsed.type === 'run-started') {
          nextRunStatus = 'running';
        } else if (parsed.type === 'run-finished') {
          nextRunStatus = RUN_STATUS_BY_FINISH[parsed.status];
        } else if (parsed.type === 'loop-iteration-started') {
          const existing = prev.loopProgress.get(parsed.loopVertexId) as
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
          const m = new Map(prev.loopProgress);
          m.set(parsed.loopVertexId, entry);
          nextLoopProgress = m;
        } else if (parsed.type === 'loop-iteration-finished') {
          const existing = prev.loopProgress.get(parsed.loopVertexId);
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
          const m = new Map(prev.loopProgress);
          m.set(parsed.loopVertexId, entry);
          nextLoopProgress = m;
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
          if (vs) {
            const m = new Map(prev.vertexStatus);
            m.set(parsed.vertexId, vs);
            nextVertexStatus = m;
          }
          const at = Date.parse(parsed.ts);
          if (parsed.type === 'vertex-started') {
            const m = new Map(prev.startedAtMs);
            m.set(parsed.vertexId, at);
            startedAtMs = m;
          } else if (vs && CLIENT_VERTEX_TERMINAL_STATUSES.has(vs)) {
            const tookMs = at - (prev.startedAtMs.get(parsed.vertexId) ?? NaN);
            if (Number.isFinite(tookMs)) {
              const m = new Map(prev.vertexDurationMs);
              m.set(parsed.vertexId, tookMs);
              vertexDurationMs = m;
            }
          }
          if (parsed.type === 'vertex-failed' || parsed.type === 'vertex-failed-handled') {
            const m = new Map(prev.vertexErrors);
            m.set(parsed.vertexId, parsed.error);
            nextVertexErrors = m;
          }
          if (parsed.type === 'vertex-built' && parsed.outputSummary) {
            const m = new Map(prev.vertexOutputSummaries);
            m.set(parsed.vertexId, parsed.outputSummary);
            nextVertexOutputSummaries = m;
          }
        }
        return {
          runStatus: nextRunStatus,
          vertexStatus: nextVertexStatus,
          vertexErrors: nextVertexErrors,
          vertexOutputSummaries: nextVertexOutputSummaries,
          loopProgress: nextLoopProgress,
          startedAtMs,
          vertexDurationMs,
          lastEventId: evId ?? prev.lastEventId,
          contentBlocks: prev.contentBlocks,
          logs: prev.logs,
          connectionStatus: prev.connectionStatus,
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
          // The gateway also closes the stream of a run that goes on: when the token
          // of the stream expires, when the run is quiet for long, and when the gateway
          // restarts. REST has no logs, content blocks or loop progress, so the stream is
          // opened again unless the run is over (sse-gateway-003-04, -004-05). What was
          // missed until then is asked for once it is open, see `askAgain`.
          reconnectOnClose: () => !endedRef.current,
          onmessage(ev) {
            // Per the kineticflux SSE wire-format rule: the event type lives
            // ONLY inside the data payload (data.type). The `ev.event` field
            // (the SSE `event:` line) is optional and must not gate processing.
            // The gateway's own events are the exception: they have no `type` (web-005-05).
            // While it is degraded the stream stays open, but events get lost.
            if (ev.event === 'gateway-degraded' || ev.event === 'gateway-recovered') {
              const connectionStatus = ev.event === 'gateway-degraded' ? 'reconnecting' : 'connected';
              setState((prev) => (prev.connectionStatus === connectionStatus ? prev : { ...prev, connectionStatus }));
              return;
            }
            // It goes on until the gateway closes it, and is opened again then (sse-gateway-004-03).
            if (!ev.data || ev.event === 'gateway-shutdown') return;
            try {
              const parsed = JSON.parse(ev.data) as RunEvent;
              handle(parsed, ev.id || null);
            } catch {
              // ignore malformed frames
            }
          },
          // RES-WEB-3a: mirrors useAuthenticatedSSE's status transitions so
          // the canvas can render the same 'connecting'|'connected'|
          // 'reconnecting'|'error' vocabulary the admin RunStatusStrip already
          // does for its own stream.
          onConnected() {
            setState((prev) => (
              prev.connectionStatus === 'connected' ? prev : { ...prev, connectionStatus: 'connected' }
            ));
          },
          onerror(err) {
            // Mirrors useAuthenticatedSSE's onerror shape for consistency, but
            // this branch is NOT how 'error' actually gets observed: the
            // wrapper's OWN onerror (authenticatedFetchEventSource.ts)
            // intercepts a FatalError and re-throws it before ever calling
            // this callback (see its `if (err instanceof FatalError) throw
            // err;` ahead of the `opts.onerror?.(err)` call) — so this
            // callback only ever sees non-fatal errors in practice. The real
            // 'error' transition happens in the outer catch below, where the
            // FatalError actually surfaces once the underlying library
            // rejects.
            if (err instanceof FatalError) throw err;
            // Nothing more comes for a run that is over: not tried again.
            if (endedRef.current) throw err;
            setState((prev) => (
              prev.connectionStatus === 'reconnecting' ? prev : { ...prev, connectionStatus: 'reconnecting' }
            ));
            // anything else: let authenticatedFetchEventSource reconnect after
            // its own real capped exponential backoff (WEB-QUAL-006) — a
            // persistent 401 also gives up as FatalError after
            // MAX_CONSECUTIVE_AUTH_RETRIES cycles instead of looping forever
            // (WEB-SEC-002), caught by the outer try/catch below.
          },
          onclose() {
            // This fires on ANY server close — both the expected end-of-stream
            // (run already terminal) and one in the middle of a run. Flip to 'reconnecting' either way; the
            // resync queries below key off this same field and are gated on
            // the run being non-terminal, so the terminal case is a harmless
            // no-op (resyncEnabled stays false once runStatus is terminal).
            setState((prev) => (
              prev.connectionStatus === 'reconnecting' ? prev : { ...prev, connectionStatus: 'reconnecting' }
            ));
          },
        });
      } catch (err) {
        // FatalError (the stream is giving up for good — e.g. WEB-SEC-002's
        // 401-retry cap, or a permanent 4xx) vs an aborted stream (intentional
        // teardown on unmount/flowRunId change, via ctrl.abort()). Only the
        // former is a genuine "stream lost" state the UI should surface; an
        // abort must not paint a stale 'error' onto a hook instance that's
        // already moving on to a new run (or unmounting).
        if (err instanceof FatalError && !ctrl.signal.aborted) {
          setState((prev) => (
            prev.connectionStatus === 'error' ? prev : { ...prev, connectionStatus: 'error' }
          ));
        }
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

  // RES-WEB-3b: REST resync fallback. Polls while the run is non-terminal AND
  // the SSE stream isn't proven healthy ('connecting' counts — SSE hasn't
  // succeeded yet either), and for CATCH_UP_MS after it opened — see the connectionStatus field's doc comment and
  // the onclose handler above. After that a healthy stream never pays for it, nor
  // does a run that has ended.
  const ended = CANVAS_TERMINAL_RUN_STATUSES.has(state.runStatus);
  useEffect(() => {
    endedRef.current = ended;
  }, [ended]);
  const connected = state.connectionStatus === 'connected';
  useEffect(() => {
    if (!connected) return;
    const timer = setTimeout(() => setCaughtUp(true), CATCH_UP_MS);
    return () => {
      clearTimeout(timer);
      setCaughtUp(false);
    };
  }, [connected, flowRunId]);
  const resyncEnabled =
    Boolean(flowRunId) &&
    !ended &&
    !(connected && caughtUp);

  const runResync = useRun(orgId, flowRunId ?? '', {
    enabled: resyncEnabled,
    refetchInterval: resyncEnabled ? RESYNC_POLL_MS : false,
  });
  // Once the run has ended, the final rows: the poll that learned of the end may have
  // read the steps before their last events were written.
  const vertexResync = useVertexResults(orgId, flowRunId ?? '', ended
    ? { enabled: Boolean(flowRunId) && !(connected && endStreamed) }
    : { live: true, enabled: resyncEnabled, refetchInterval: resyncEnabled ? RESYNC_POLL_MS : false });

  // Asked anew once the stream is open: an answer from before does not tell what came until then.
  const { refetch: askForRun } = runResync;
  const { refetch: askForSteps } = vertexResync;
  const askAgain = useEffectEvent(() => {
    if (!resyncEnabled) return;
    void askForRun();
    void askForSteps();
  });
  useEffect(() => {
    if (connected) askAgain();
  }, [connected]);

  useEffect(() => {
    const runData = runResync.data;
    if (!runData) return;
    const resolved = RUN_STATUS_FROM_SERVER[runData.status];
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState((prev) => {
      // SSE's own terminal event is always authoritative once delivered — a
      // stale in-flight REST response that resolves just after must never
      // regress an already-terminal status back to e.g. 'running'.
      if (CANVAS_TERMINAL_RUN_STATUSES.has(prev.runStatus)) return prev;
      if (prev.runStatus === resolved) return prev;
      return { ...prev, runStatus: resolved };
    });
  }, [runResync.data]);

  useEffect(() => {
    const rows = vertexResync.data;
    // Array.isArray, not just truthiness: `data` is server-shaped, not
    // TS-enforced at runtime — a malformed/unexpected wire response must
    // degrade to "nothing to reconcile yet", never throw out of a state effect.
    if (!Array.isArray(rows) || rows.length === 0) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState((prev) => {
      let changed = false;
      const nextVertexStatus = new Map(prev.vertexStatus);
      const nextVertexErrors = new Map(prev.vertexErrors);
      const nextVertexOutputSummaries = new Map(prev.vertexOutputSummaries);
      const vertexDurationMs = new Map(prev.vertexDurationMs);
      // A step in a loop has a row for each iteration. The last one says how it is now.
      const lastRows = new Map(rows.map((row) => [row.vertexId, row]));
      for (const row of lastRows.values()) {
        if (row.durationMs !== null && row.durationMs !== undefined && !vertexDurationMs.has(row.vertexId)) {
          vertexDurationMs.set(row.vertexId, row.durationMs);
          changed = true;
        }
        const current = nextVertexStatus.get(row.vertexId);
        if (current !== undefined && CLIENT_VERTEX_TERMINAL_STATUSES.has(current)) {
          // SSE already resolved this vertex — REST resync only fills gaps,
          // it never regresses a status SSE has already confirmed.
          continue;
        }
        const mapped = VERTEX_STATUS_FROM_SERVER[row.status];
        if (mapped && current !== mapped) {
          nextVertexStatus.set(row.vertexId, mapped);
          changed = true;
        }
        if (row.error && nextVertexErrors.get(row.vertexId) !== row.error) {
          nextVertexErrors.set(row.vertexId, row.error);
          changed = true;
        }
        if (row.outputSummary && nextVertexOutputSummaries.get(row.vertexId) !== row.outputSummary) {
          nextVertexOutputSummaries.set(row.vertexId, row.outputSummary);
          changed = true;
        }
      }
      if (!changed) return prev;
      return {
        ...prev,
        vertexStatus: nextVertexStatus,
        vertexErrors: nextVertexErrors,
        vertexOutputSummaries: nextVertexOutputSummaries,
        vertexDurationMs,
      };
    });
  }, [vertexResync.data]);

  return state;
}
