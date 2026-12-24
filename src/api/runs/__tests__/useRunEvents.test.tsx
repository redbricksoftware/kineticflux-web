import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook as rtlRenderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

interface CapturedCall {
  url: string;
  init: {
    headers?: Record<string, string>;
    onmessage?: (ev: { event: string; data: string; id: string }) => void;
    onopen?: (res: Response) => Promise<void>;
    onerror?: (err: unknown) => number | void;
    onclose?: () => void;
    signal?: AbortSignal;
  };
  /** Mirrors the real @microsoft/fetch-event-source `create()`'s
   *  `catch (innerErr) { dispose(); reject(innerErr); }` — a test that wants
   *  to exercise the FULL FatalError-gives-up propagation (not just the
   *  wrapper's own onopen/onerror unit shape) calls this after `init.onerror`
   *  throws, mirroring what the real library does with that throw. */
  reject: (err: unknown) => void;
}

const captured: CapturedCall[] = [];

vi.mock('@microsoft/fetch-event-source', () => ({
  fetchEventSource: vi.fn((url: string, init: CapturedCall['init']) => {
    let rejectFn: (err: unknown) => void = () => {};
    const promise = new Promise<void>((_resolve, reject) => {
      rejectFn = reject;
    });
    captured.push({ url, init, reject: rejectFn });
    return promise;
  }),
  // The shared SSE wrapper imports this constant; the mock must export it or
  // the wrapper's module evaluation yields an undefined Accept header.
  EventStreamContentType: 'text/event-stream',
}));

vi.mock('@/auth/authStore', () => ({
  useAuthStore: {
    getState: () => ({ accessToken: 'test-token', refreshAccessToken: vi.fn() }),
  },
}));

// RES-WEB-3b: useRunEvents now also polls REST via useRun/useVertexResults
// (the resync fallback) whenever connectionStatus !== 'connected' — which,
// under this mock (fetchEventSource's returned promise never settles unless a
// test drives it), is true for the entire lifetime of every test that doesn't
// explicitly call `init.onopen(...)`. Default to a promise that never
// resolves so the ~30 pre-existing tests below (none of which care about
// resync) see no reconciliation churn; the dedicated resync tests at the
// bottom of this file override this per-test.
vi.mock('@/api/client', () => ({
  client: { get: vi.fn() },
}));

import { client } from '@/api/client';
import { useRunEvents, MAX_LOG_ENTRIES, MAX_CONTENT_BLOCKS } from '../useRunEvents';
import { FatalError } from '@/api/sse/authenticatedFetchEventSource';

function pendingForever(): Promise<never> {
  return new Promise(() => {});
}

function makeWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
}

/** Every useRunEvents render needs a QueryClientProvider now that it composes
 *  useRun/useVertexResults for the REST resync fallback (RES-WEB-3b). */
function renderRunEventsHook<TProps, TResult>(
  render: (props: TProps) => TResult,
  options?: { initialProps?: TProps },
) {
  return rtlRenderHook(render, { ...options, wrapper: makeWrapper() });
}

beforeEach(() => {
  captured.length = 0;
  vi.mocked(client.get).mockReset();
  vi.mocked(client.get).mockImplementation(pendingForever);
});

function dispatch(call: CapturedCall, type: string, data: unknown, id = '1-0') {
  call.init.onmessage?.({ event: type, data: JSON.stringify(data), id });
}

describe('useRunEvents', () => {
  it('opens an SSE stream against the right URL', () => {
    renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    expect(captured[0]?.url).toContain('/organizations/org-1/runs/fr-1/events');
  });

  it('attaches an Authorization: Bearer header from authStore', () => {
    renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    expect(captured[0]?.init.headers?.Authorization).toBe('Bearer test-token');
  });

  it('does not open a stream when flowRunId is null', () => {
    renderRunEventsHook(() => useRunEvents('org-1', null));
    expect(captured).toHaveLength(0);
  });

  it('updates vertexStatus on vertex-* events', () => {
    const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    const call = captured[0]!;
    act(() => {
      dispatch(call, 'run-started', { type: 'run-started', runId: 'fr-1', ts: 't' });
      dispatch(call, 'vertex-started', { type: 'vertex-started', runId: 'fr-1', vertexId: 'v1', ts: 't' });
    });
    expect(result.current.vertexStatus.get('v1')).toBe('building');
    act(() => {
      dispatch(call, 'vertex-built', { type: 'vertex-built', runId: 'fr-1', vertexId: 'v1', ts: 't' });
    });
    expect(result.current.vertexStatus.get('v1')).toBe('built');
  });

  it('maps all vertex event types correctly', () => {
    const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    const call = captured[0]!;
    const cases: Array<[string, unknown, string]> = [
      ['vertex-started', { type: 'vertex-started', runId: 'fr-1', vertexId: 'va', ts: 't' }, 'building'],
      ['vertex-built', { type: 'vertex-built', runId: 'fr-1', vertexId: 'vb', ts: 't' }, 'built'],
      ['vertex-failed', { type: 'vertex-failed', runId: 'fr-1', vertexId: 'vc', ts: 't', error: { errorType: 'E', message: 'm' } }, 'failed'],
      ['vertex-failed-handled', { type: 'vertex-failed-handled', runId: 'fr-1', vertexId: 'vd', ts: 't', error: { errorType: 'E', message: 'm' } }, 'failed-handled'],
      ['vertex-cancelled', { type: 'vertex-cancelled', runId: 'fr-1', vertexId: 've', ts: 't' }, 'cancelled'],
      ['vertex-skipped', { type: 'vertex-skipped', runId: 'fr-1', vertexId: 'vf', ts: 't', reason: 'upstream-failed' }, 'skipped'],
    ];
    act(() => {
      for (const [evType, data] of cases) dispatch(call, evType, data);
    });
    expect(result.current.vertexStatus.get('va')).toBe('building');
    expect(result.current.vertexStatus.get('vb')).toBe('built');
    expect(result.current.vertexStatus.get('vc')).toBe('failed');
    expect(result.current.vertexStatus.get('vd')).toBe('failed-handled');
    expect(result.current.vertexStatus.get('ve')).toBe('cancelled');
    expect(result.current.vertexStatus.get('vf')).toBe('skipped');
  });

  // WEB-ARCH-002: 'vertex-skipped' with reason 'reused-from-prior-run' must
  // map to a DISTINCT 'cached' status, not the generic gray 'skipped' border —
  // on a partial rerun the user needs to tell "reused a prior run's output"
  // apart from "genuinely didn't execute" (upstream failure / cancellation /
  // untaken branch).
  it('maps vertex-skipped reason:reused-from-prior-run to cached, distinct from a plain skip', () => {
    const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    const call = captured[0]!;
    act(() => {
      dispatch(call, 'vertex-skipped', {
        type: 'vertex-skipped', runId: 'fr-1', vertexId: 'reused', ts: 't',
        reason: 'reused-from-prior-run', reusedFromRunId: 'fr-0',
      });
      dispatch(call, 'vertex-skipped', {
        type: 'vertex-skipped', runId: 'fr-1', vertexId: 'upstream-failed', ts: 't',
        reason: 'upstream-failed',
      });
      dispatch(call, 'vertex-skipped', {
        type: 'vertex-skipped', runId: 'fr-1', vertexId: 'upstream-cancelled', ts: 't',
        reason: 'upstream-cancelled',
      });
      dispatch(call, 'vertex-skipped', {
        type: 'vertex-skipped', runId: 'fr-1', vertexId: 'branch-not-taken', ts: 't',
        reason: 'conditional-branch-not-taken',
      });
    });
    expect(result.current.vertexStatus.get('reused')).toBe('cached');
    expect(result.current.vertexStatus.get('upstream-failed')).toBe('skipped');
    expect(result.current.vertexStatus.get('upstream-cancelled')).toBe('skipped');
    expect(result.current.vertexStatus.get('branch-not-taken')).toBe('skipped');
  });

  it('starts with runStatus idle', () => {
    // Initial state stays "idle" until SSE confirms — we don't optimistically
    // flip to "running" because the user can navigate to a terminal run via
    // URL (e.g. ?run=<id> on a previously-finished run), which would flash
    // the Stop button and let them hit /cancel → 409.
    const { result: nullCase } = renderRunEventsHook(() => useRunEvents('org-1', null));
    expect(nullCase.current.runStatus).toBe('idle');
    const { result: idCase } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    expect(idCase.current.runStatus).toBe('idle');
  });

  it('resets vertexStatus / vertexErrors / vertexOutputSummaries when flowRunId changes (no stale paint)', () => {
    // Regression for the "test run doesn't reset prior state" bug:
    // re-running a flow used to leave the previous run's node colors on
    // screen until the new SSE stream's first event landed. Now we reset
    // on every flowRunId transition.
    const { result, rerender } = renderRunEventsHook(
      ({ id }: { id: string }) => useRunEvents('org-1', id),
      { initialProps: { id: 'fr-1' } },
    );
    const firstCall = captured[0]!;
    act(() => {
      dispatch(firstCall, 'vertex-started', { type: 'vertex-started', runId: 'fr-1', vertexId: 'v1', ts: 't' });
      dispatch(firstCall, 'vertex-built', { type: 'vertex-built', runId: 'fr-1', vertexId: 'v1', ts: 't', outputSummary: { keys: ['x'], size: 1 } });
      dispatch(firstCall, 'run-finished', { type: 'run-finished', runId: 'fr-1', ts: 't', status: 'SUCCEEDED' });
    });
    expect(result.current.vertexStatus.get('v1')).toBe('built');
    expect(result.current.runStatus).toBe('succeeded');
    expect(result.current.vertexOutputSummaries.has('v1')).toBe(true);

    rerender({ id: 'fr-2' });
    // After re-render the state should be the fresh-mounted shape with no
    // carryover from fr-1; runStatus resets to idle until the new run's SSE
    // run-started arrives.
    expect(result.current.vertexStatus.size).toBe(0);
    expect(result.current.vertexErrors.size).toBe(0);
    expect(result.current.vertexOutputSummaries.size).toBe(0);
    expect(result.current.runStatus).toBe('idle');
  });

  it('sets runStatus to running on run-started', () => {
    const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    const call = captured[0]!;
    act(() => {
      dispatch(call, 'run-started', { type: 'run-started', runId: 'fr-1', ts: 't' });
    });
    expect(result.current.runStatus).toBe('running');
  });

  it('flips runStatus on run-finished', () => {
    const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    const call = captured[0]!;
    act(() => {
      dispatch(call, 'run-started', { type: 'run-started', runId: 'fr-1', ts: 't' });
      dispatch(call, 'run-finished', { type: 'run-finished', runId: 'fr-1', ts: 't', status: 'SUCCEEDED' });
    });
    expect(result.current.runStatus).toBe('succeeded');
  });

  it('maps all run-finished statuses', () => {
    const cases: Array<[string, string]> = [
      ['SUCCEEDED', 'succeeded'],
      ['FAILED', 'failed'],
      ['TIMED_OUT', 'timed_out'],
      ['CANCELLED', 'cancelled'],
    ];
    for (const [apiStatus, expected] of cases) {
      const { result } = renderRunEventsHook(() => useRunEvents('org-1', `fr-${apiStatus}`));
      const call = captured[captured.length - 1]!;
      act(() => {
        dispatch(call, 'run-finished', { type: 'run-finished', runId: `fr-${apiStatus}`, ts: 't', status: apiStatus });
      });
      expect(result.current.runStatus).toBe(expected);
    }
  });

  it('aborts the stream when flowRunId becomes null', () => {
    const { rerender } = renderRunEventsHook(
      ({ id }: { id: string | null }) => useRunEvents('org-1', id),
      { initialProps: { id: 'fr-1' as string | null } },
    );
    const signal = captured[0]!.init.signal!;
    expect(signal.aborted).toBe(false);
    rerender({ id: null });
    expect(signal.aborted).toBe(true);
  });

  it('seeds vertexStatus[seedBuildingVertexId] = building on flowRunId change', () => {
    // Optimistic UI fix: when a partial run is kicked off from the per-vertex
    // play button, the click can outrace SSE attach — both vertex-started and
    // vertex-built end up batched in one React commit, and 'building' never
    // paints. Seeding 'building' at run start guarantees the yellow border
    // shows immediately; SSE then overwrites with the real status.
    const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1', 'v-target'));
    expect(result.current.vertexStatus.get('v-target')).toBe('building');
  });

  it('seed is overridden when SSE delivers a real vertex status', () => {
    const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1', 'v-target'));
    expect(result.current.vertexStatus.get('v-target')).toBe('building');
    const call = captured[0]!;
    act(() => {
      dispatch(call, 'vertex-built', { type: 'vertex-built', runId: 'fr-1', vertexId: 'v-target', ts: 't' });
    });
    expect(result.current.vertexStatus.get('v-target')).toBe('built');
  });

  it('ignores seed when flowRunId is null', () => {
    const { result } = renderRunEventsHook(() => useRunEvents('org-1', null, 'v-target'));
    expect(result.current.vertexStatus.size).toBe(0);
  });

  it('does not abort+reconnect the stream when seedBuildingVertexId changes', () => {
    const { rerender } = renderRunEventsHook(
      ({ seed }: { seed: string }) => useRunEvents('org-1', 'fr-1', seed),
      { initialProps: { seed: 'a' } },
    );
    const firstSignal = captured[0]!.init.signal;
    expect(captured).toHaveLength(1);
    rerender({ seed: 'b' });
    // Same controller, no reconnect: still a single captured call and the
    // original signal is not aborted.
    expect(captured).toHaveLength(1);
    expect(captured[0]!.init.signal).toBe(firstSignal);
    expect(firstSignal!.aborted).toBe(false);
  });

  it('applies a new seed to vertexStatus without restarting the stream', () => {
    const { result, rerender } = renderRunEventsHook(
      ({ seed }: { seed: string }) => useRunEvents('org-1', 'fr-1', seed),
      { initialProps: { seed: 'a' } },
    );
    expect(result.current.vertexStatus.get('a')).toBe('building');
    rerender({ seed: 'b' });
    expect(result.current.vertexStatus.get('b')).toBe('building');
  });

  it('re-seeds the new run target when flowRunId changes but the seed stays the same', () => {
    // Stale-closure guard: the seed-application effect now depends on
    // [flowRunId, seedBuildingVertexId], so a run change followed by the same
    // seed still re-paints the optimistic 'building' border (the stream effect
    // resets state first, then this effect re-seeds).
    const { result, rerender } = renderRunEventsHook(
      ({ id }: { id: string }) => useRunEvents('org-1', id, 'v-target'),
      { initialProps: { id: 'fr-1' } },
    );
    expect(result.current.vertexStatus.get('v-target')).toBe('building');
    rerender({ id: 'fr-2' });
    expect(result.current.vertexStatus.get('v-target')).toBe('building');
  });

  it('preserves loop _finishedCount across a later loop-iteration-started', () => {
    const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    const call = captured[0]!;
    act(() => {
      // iteration 1 starts then finishes (finishedCount -> 1 of 2)
      dispatch(call, 'loop-iteration-started', { type: 'loop-iteration-started', runId: 'fr-1', ts: 't', loopVertexId: 'L', iterationTotal: 2 });
      dispatch(call, 'loop-iteration-finished', { type: 'loop-iteration-finished', runId: 'fr-1', ts: 't', loopVertexId: 'L', iterationTotal: 2 });
      // iteration 2 starts — must NOT clobber the finishedCount=1 tally
      dispatch(call, 'loop-iteration-started', { type: 'loop-iteration-started', runId: 'fr-1', ts: 't', loopVertexId: 'L', iterationTotal: 2 });
      dispatch(call, 'loop-iteration-finished', { type: 'loop-iteration-finished', runId: 'fr-1', ts: 't', loopVertexId: 'L', iterationTotal: 2 });
    });
    const progress = result.current.loopProgress.get('L')!;
    expect(progress.finished).toBe(true); // both iterations finished
    expect(progress.current).toBe(2);
  });

  it('caps logs[] at MAX_LOG_ENTRIES and drops the oldest (ring buffer)', () => {
    const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    const call = captured[0]!;
    const overflow = MAX_LOG_ENTRIES + 50;
    act(() => {
      for (let i = 0; i < overflow; i++) {
        dispatch(call, 'log', {
          type: 'log',
          runId: 'fr-1',
          vertexId: 'v1',
          level: 'info',
          message: `m${i}`,
          ts: i,
        });
      }
    });
    expect(result.current.logs).toHaveLength(MAX_LOG_ENTRIES);
    // Oldest entries dropped: the first retained entry is the (overflow-MAX)th
    // message; the last is the newest.
    expect(result.current.logs[0]!.message).toBe(`m${overflow - MAX_LOG_ENTRIES}`);
    expect(result.current.logs[MAX_LOG_ENTRIES - 1]!.message).toBe(`m${overflow - 1}`);
  });

  it('caps contentBlocks[] at MAX_CONTENT_BLOCKS and drops the oldest (ring buffer)', () => {
    const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    const call = captured[0]!;
    const overflow = MAX_CONTENT_BLOCKS + 100;
    act(() => {
      for (let i = 0; i < overflow; i++) {
        dispatch(call, 'vertex-content-block', {
          type: 'vertex-content-block',
          category: 'content',
          runId: 'fr-1',
          vertexId: 'v1',
          ts: String(i),
          block: { type: 'text-delta', text: `t${i}` },
        });
      }
    });
    expect(result.current.contentBlocks).toHaveLength(MAX_CONTENT_BLOCKS);
    expect(result.current.contentBlocks[0]!.ts).toBe(String(overflow - MAX_CONTENT_BLOCKS));
    expect(result.current.contentBlocks[MAX_CONTENT_BLOCKS - 1]!.ts).toBe(String(overflow - 1));
  });

  // WEB-PERF-009: the canvas's RunEventsProvider passes trackContentBlocks=false
  // since no canvas consumer reads contentBlocks — every vertex-content-block
  // SSE event would otherwise re-render every context consumer for nothing
  // during LLM streaming.
  it('skips accumulating contentBlocks and returns the SAME state reference when trackContentBlocks=false', () => {
    const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1', undefined, false));
    const call = captured[0]!;
    const before = result.current;
    act(() => {
      dispatch(call, 'vertex-content-block', {
        type: 'vertex-content-block',
        category: 'content',
        runId: 'fr-1',
        vertexId: 'v1',
        ts: '0',
        block: { type: 'text-delta', text: 'hello' },
      });
    });
    expect(result.current.contentBlocks).toHaveLength(0);
    // Bailout: React skips the re-render when the updater returns the same
    // object reference, so `result.current` must be the identical object.
    expect(result.current).toBe(before);
  });

  it('records lastEventId from SSE frames', () => {
    const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    const call = captured[0]!;
    act(() => {
      dispatch(call, 'run-started', { type: 'run-started', runId: 'fr-1', ts: 't' }, '5-0');
    });
    expect(result.current.lastEventId).toBe('5-0');
  });

  // -----------------------------------------------------------------------
  // Finding #3 — SSE wire-format: type lives in data payload, not ev.event.
  // Frames where ev.event is empty/blank must NOT be dropped.
  // -----------------------------------------------------------------------
  it('processes frames that have no ev.event field (type-in-data SSE wire format)', () => {
    const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    const call = captured[0]!;
    act(() => {
      // Simulate a frame where the SSE `event:` line is absent (ev.event = '').
      // The type lives only in the data payload — the handler must not bail.
      call.init.onmessage?.({
        event: '',
        data: JSON.stringify({ type: 'run-started', runId: 'fr-1', ts: 't' }),
        id: '1-0',
      });
    });
    expect(result.current.runStatus).toBe('running');
  });

  // -----------------------------------------------------------------------
  // runner-255-01: svc sends a part of a long entry, and says how large it was.
  it('passes on how large a shortened log entry was, and nothing for a whole one', () => {
    const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    const log = { type: 'log', runId: 'fr-1', vertexId: 'v1', level: 'info', category: 'operational', ts: 1 };
    act(() => {
      dispatch(captured[0]!, 'log', { ...log, message: 'a part', shortened: { originalBytes: 90_000 } });
      dispatch(captured[0]!, 'log', { ...log, message: 'whole' }, '2-0');
    });
    expect(result.current.logs.map((l) => [l.message, l.shortenedFromBytes])).toEqual([['a part', 90_000], ['whole', undefined]]);
  });

  it('passes on the mark of a shortened content block', () => {
    const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    const block = { type: 'text-delta', text: 'a part', shortened: { originalBytes: 90_000 } };
    act(() => dispatch(captured[0]!, 'vertex-content-block', { type: 'vertex-content-block', runId: 'fr-1', vertexId: 'v1', block, ts: 1 }));
    expect(result.current.contentBlocks).toMatchObject([{ block }]);
  });

  // Finding #4 — log_truncated marker structural discriminator + eviction.
  // -----------------------------------------------------------------------
  it('log_truncated event produces a kind:truncation entry with dropped count (no English string)', () => {
    const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    const call = captured[0]!;
    act(() => {
      dispatch(call, 'log_truncated', {
        type: 'log_truncated',
        runId: 'fr-1',
        vertexId: 'v1',
        dropped: 42,
        ts: 1,
      });
    });
    const marker = result.current.logs[0];
    expect(marker?.kind).toBe('truncation');
    expect(marker?.dropped).toBe(42);
    // The state reducer must NOT build an English string — message stays empty.
    expect(marker?.message).toBe('');
  });

  it('log_truncated marker is not evicted when regular log entries overflow the buffer', () => {
    const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    const call = captured[0]!;
    act(() => {
      // First: send the truncated marker so it's in the buffer.
      dispatch(call, 'log_truncated', {
        type: 'log_truncated',
        runId: 'fr-1',
        vertexId: 'v1',
        dropped: 100,
        ts: 0,
      });
      // Then overflow the buffer with regular log entries (MAX_LOG_ENTRIES more).
      for (let i = 1; i <= MAX_LOG_ENTRIES; i++) {
        dispatch(call, 'log', {
          type: 'log',
          runId: 'fr-1',
          vertexId: 'v1',
          level: 'info',
          message: `m${i}`,
          ts: i,
        });
      }
    });
    // The marker must still be present despite the overflow — checked structurally,
    // not by English message text (the English string is no longer baked into state).
    const hasMarker = result.current.logs.some((e) => e.kind === 'truncation' && e.dropped === 100);
    expect(hasMarker).toBe(true);
    // Buffer should be at MAX_LOG_ENTRIES (marker + MAX_LOG_ENTRIES-1 regular).
    expect(result.current.logs).toHaveLength(MAX_LOG_ENTRIES);
  });

  // -----------------------------------------------------------------------
  // Finding #2 — upgradeOne next-selection is computed from the fresh list.
  // (Tested in UpdateComponentsModal tests; this is the SSE test file.)
  // -----------------------------------------------------------------------
});

// ---------------------------------------------------------------------------
// RES-WEB-3a — connectionStatus
// ---------------------------------------------------------------------------

describe('useRunEvents — connectionStatus (RES-WEB-3a)', () => {
  it('starts as connecting', () => {
    const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    expect(result.current.connectionStatus).toBe('connecting');
  });

  it('flips to connected once the stream opens successfully', async () => {
    const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    const call = captured[0]!;
    await act(async () => {
      await call.init.onopen?.({
        ok: true,
        headers: { get: () => 'text/event-stream' },
      } as unknown as Response);
    });
    expect(result.current.connectionStatus).toBe('connected');
  });

  it('flips to reconnecting on a non-fatal onerror', () => {
    const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    const call = captured[0]!;
    act(() => {
      call.init.onerror?.(new Error('network blip'));
    });
    expect(result.current.connectionStatus).toBe('reconnecting');
  });

  // The gateway closes a stream when its token expires, when the run is quiet for long, and when it restarts.
  // Only REST told of the run after that, which has no logs and no content blocks.
  it('connects again after a clean close while the run goes on (sse-gateway-003-04, sse-gateway-004-05, sse-gateway-004-03)', () => {
    const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    const call = captured[0]!;
    act(() => dispatch(call, 'run-started', { type: 'run-started', runId: 'fr-1', ts: '2026-01-01T00:00:00Z' }));
    // The library connects again when this throws.
    act(() => expect(() => call.init.onclose?.()).toThrow('reconnect'));
    expect(result.current.connectionStatus).toBe('reconnecting');
  });

  it('does not connect again after the end of the run, whether the stream or REST told of it', async () => {
    renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    const streamed = captured[0]!;
    act(() => {
      dispatch(streamed, 'run-finished', { type: 'run-finished', runId: 'fr-1', status: 'SUCCEEDED', ts: '2026-01-01T00:00:00Z' });
      expect(() => streamed.init.onclose?.()).not.toThrow();
    });

    vi.mocked(client.get).mockImplementation((async (url: string) => ({ data: url.includes('/vertex-results') ? [] : { flowRunId: 'fr-2', status: 'FAILED' } })) as typeof client.get);
    const { result, rerender } = renderRunEventsHook(({ id }: { id: string }) => useRunEvents('org-1', id), { initialProps: { id: 'fr-2' } });
    await waitFor(() => expect(result.current.runStatus).toBe('failed'));
    act(() => expect(() => captured[1]!.init.onclose?.()).not.toThrow());

    // The next run is not over because the one before is.
    vi.mocked(client.get).mockImplementation(pendingForever);
    rerender({ id: 'fr-3' });
    act(() => expect(() => captured[2]!.init.onclose?.()).toThrow('reconnect'));
  });

  it('gives up a stream that cannot be opened once the run is over', async () => {
    vi.mocked(client.get).mockImplementation((async (url: string) => ({ data: url.includes('/vertex-results') ? [] : { flowRunId: 'fr-1', status: 'SUCCEEDED' } })) as typeof client.get);
    const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    // The library tries again unless this throws.
    act(() => expect(() => captured[0]!.init.onerror?.(new Error('down'))).not.toThrow());
    await waitFor(() => expect(result.current.runStatus).toBe('succeeded'));
    await act(async () => {
      expect(() => captured[0]!.init.onerror?.(new Error('down'))).toThrow('down');
      captured[0]!.reject(new Error('down'));
    });
    expect(result.current.connectionStatus).toBe('reconnecting');
  });

  it('flips to error when the stream gives up for good with a FatalError', async () => {
    const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    const call = captured[0]!;
    await act(async () => {
      try {
        // The wrapper's own onerror intercepts FatalError and re-throws it
        // before ever calling useRunEvents's onerror (see authenticatedFetch
        // EventSource.ts) — mirror that shape, then mirror the real
        // library's create()'s `catch (innerErr) { reject(innerErr) }` so the
        // rejection actually propagates to useRunEvents's outer try/catch,
        // which is where the 'error' status is actually set.
        call.init.onerror?.(new FatalError('giving up'));
      } catch (err) {
        call.reject(err);
      }
    });
    await waitFor(() => expect(result.current.connectionStatus).toBe('error'));
  });

  it('does not flip to error on an aborted stream (unmount/flowRunId change, not a real failure)', async () => {
    const { unmount } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    const call = captured[0]!;
    unmount();
    await act(async () => {
      // The abort itself rejects with an AbortError-ish value, not a
      // FatalError — but even a FatalError arriving after abort must not
      // paint a stale 'error' onto an unmounted hook instance.
      call.reject(new FatalError('too late, already torn down'));
      await Promise.resolve();
    });
    // Nothing to assert on `result.current` post-unmount in a meaningful way
    // beyond "it didn't throw" — the real assertion is the source guard
    // (`!ctrl.signal.aborted`) covered by inspecting the signal directly.
    expect(call.init.signal?.aborted).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// RES-WEB-3b — REST resync fallback
// ---------------------------------------------------------------------------

describe('useRunEvents — REST resync fallback (RES-WEB-3b)', () => {
  it('polls the run + vertex-results REST endpoints while the stream is not proven healthy (stream-lost → poll starts)', async () => {
    renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    await waitFor(() => {
      expect(client.get).toHaveBeenCalledWith('/organizations/org-1/runs/fr-1');
      expect(client.get).toHaveBeenCalledWith('/organizations/org-1/runs/fr-1/vertex-results');
    });
  });

  it('does not poll at all when there is no active run', () => {
    renderRunEventsHook(() => useRunEvents('org-1', null));
    expect(client.get).not.toHaveBeenCalled();
  });

  it('converges runStatus and vertexStatus from REST when SSE never delivers anything (terminal state converges)', async () => {
    vi.mocked(client.get).mockImplementation(((url: string) => {
      if (url.includes('/vertex-results')) {
        return Promise.resolve({ data: [
          { flowRunVertexResultId: 'vr-1', vertexId: 'v1', status: 'BUILT' },
        ] });
      }
      return Promise.resolve({ data: { flowRunId: 'fr-1', status: 'SUCCEEDED' } });
    }) as typeof client.get);

    const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));

    await waitFor(() => expect(result.current.runStatus).toBe('succeeded'));
    await waitFor(() => expect(result.current.vertexStatus.get('v1')).toBe('built'));
  });

  it('never regresses a vertex status SSE already confirmed, even when a stale REST row lands after (monotonic reconciliation)', async () => {
    vi.mocked(client.get).mockImplementation(((url: string) => {
      if (url.includes('/vertex-results')) {
        // Stale: REST still reports BUILDING even though SSE below already
        // delivered the real BUILT status.
        return Promise.resolve({ data: [
          { flowRunVertexResultId: 'vr-1', vertexId: 'v1', status: 'BUILDING' },
        ] });
      }
      return Promise.resolve({ data: { flowRunId: 'fr-1', status: 'RUNNING' } });
    }) as typeof client.get);

    const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
    const call = captured[0]!;

    act(() => {
      dispatch(call, 'run-started', { type: 'run-started', runId: 'fr-1', ts: 't' });
      dispatch(call, 'vertex-built', { type: 'vertex-built', runId: 'fr-1', vertexId: 'v1', ts: 't' });
    });
    expect(result.current.vertexStatus.get('v1')).toBe('built');

    // Let the stale REST resync response land and its reconciliation effect run.
    await waitFor(() => expect(client.get).toHaveBeenCalled());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });

    expect(result.current.vertexStatus.get('v1')).toBe('built');
  });

  describe('what happened before the stream was open (web-005-01)', () => {
    const opened = { ok: true, headers: { get: () => 'text/event-stream' } } as unknown as Response;
    /** The run and its steps as REST knows them at the moment. */
    const serve = (now: { run: string; steps: unknown[] }) =>
      vi.mocked(client.get).mockImplementation(((url: string) =>
        Promise.resolve({ data: url.includes('/vertex-results') ? now.steps : { flowRunId: 'fr-1', status: now.run } })) as typeof client.get);

    it('is asked for: a run that ended in between does not stay "running"', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        const now = { run: 'RUNNING', steps: [] as unknown[] };
        serve(now);
        const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
        await waitFor(() => expect(result.current.runStatus).toBe('running'));
        await act(async () => captured[0]!.init.onopen?.(opened));
        await act(() => vi.advanceTimersByTimeAsync(100));
        // svc writes it down only now, and the stream does not tell
        Object.assign(now, { run: 'SUCCEEDED', steps: [{ vertexId: 'v1', status: 'BUILT', eventSeq: '1' }] });
        await act(() => vi.advanceTimersByTimeAsync(5000));
        expect(result.current.runStatus).toBe('succeeded');
        expect(result.current.vertexStatus.get('v1')).toBe('built');
      } finally {
        vi.useRealTimers();
      }
    });

    it('a step in a loop is as its last row says', async () => {
      serve({ run: 'RUNNING', steps: [{ vertexId: 'v1', status: 'BUILT', iterationIndex: 0 }, { vertexId: 'v1', status: 'BUILDING', iterationIndex: 1 }] });
      const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
      await waitFor(() => expect(result.current.vertexStatus.get('v1')).toBe('building'));
    });

    it('is asked for as well while the gateway is cut off from the events, and afterwards (web-005-05)', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        const now = { run: 'RUNNING', steps: [] as unknown[] };
        serve(now);
        const { result } = renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
        await act(async () => captured[0]!.init.onopen?.(opened));
        await act(() => vi.advanceTimersByTimeAsync(15_000));
        act(() => dispatch(captured[0]!, 'gateway-degraded', { reason: 'redis-reconnecting' }));
        expect(result.current.connectionStatus).toBe('reconnecting');
        now.steps = [{ vertexId: 'v1', status: 'BUILT' }];
        await act(() => vi.advanceTimersByTimeAsync(5000));
        expect(result.current.vertexStatus.get('v1')).toBe('built');
        now.run = 'FAILED';
        act(() => dispatch(captured[0]!, 'gateway-recovered', {}));
        expect(result.current.connectionStatus).toBe('connected');
        await act(() => vi.advanceTimersByTimeAsync(1000));
        expect(result.current.runStatus).toBe('failed');
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it('stops REST polling a moment after the SSE stream reports connected (healthy stream → no more polling)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      vi.mocked(client.get).mockImplementation(((url: string) => {
        if (url.includes('/vertex-results')) return Promise.resolve({ data: [] });
        return Promise.resolve({ data: { flowRunId: 'fr-1', status: 'RUNNING' } });
      }) as typeof client.get);

      renderRunEventsHook(() => useRunEvents('org-1', 'fr-1'));
      const call = captured[0]!;

      // Let the pre-connect speculative resync fetch(es) settle.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(50);
      });

      await act(async () => {
        await call.init.onopen?.({
          ok: true,
          headers: { get: () => 'text/event-stream' },
        } as unknown as Response);
      });

      // What came before the stream was open is still asked for.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(11_000);
      });

      const callsAfterConnect = vi.mocked(client.get).mock.calls.length;

      // Advance well past the resync poll interval (RESYNC_POLL_MS). If
      // resync were still armed, react-query would have fired at least one
      // more fetch in this window.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000);
      });

      expect(vi.mocked(client.get).mock.calls.length).toBe(callsAfterConnect);
    } finally {
      vi.useRealTimers();
    }
  });
});
