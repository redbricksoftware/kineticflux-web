import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';

interface CapturedCall {
  url: string;
  init: {
    headers?: Record<string, string>;
    onmessage?: (ev: { event: string; data: string; id: string }) => void;
    onopen?: (res: Response) => Promise<void>;
    signal?: AbortSignal;
  };
}

const captured: CapturedCall[] = [];

vi.mock('@microsoft/fetch-event-source', () => ({
  fetchEventSource: vi.fn((url: string, init: CapturedCall['init']) => {
    captured.push({ url, init });
    return new Promise(() => {});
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

import { useRunEvents, MAX_LOG_ENTRIES, MAX_CONTENT_BLOCKS } from '../useRunEvents';

beforeEach(() => {
  captured.length = 0;
});

function dispatch(call: CapturedCall, type: string, data: unknown, id = '1-0') {
  call.init.onmessage?.({ event: type, data: JSON.stringify(data), id });
}

describe('useRunEvents', () => {
  it('opens an SSE stream against the right URL', () => {
    renderHook(() => useRunEvents('org-1', 'fr-1'));
    expect(captured[0]?.url).toContain('/organizations/org-1/runs/fr-1/events');
  });

  it('attaches an Authorization: Bearer header from authStore', () => {
    renderHook(() => useRunEvents('org-1', 'fr-1'));
    expect(captured[0]?.init.headers?.Authorization).toBe('Bearer test-token');
  });

  it('does not open a stream when flowRunId is null', () => {
    renderHook(() => useRunEvents('org-1', null));
    expect(captured).toHaveLength(0);
  });

  it('updates vertexStatus on vertex-* events', () => {
    const { result } = renderHook(() => useRunEvents('org-1', 'fr-1'));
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
    const { result } = renderHook(() => useRunEvents('org-1', 'fr-1'));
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
    const { result } = renderHook(() => useRunEvents('org-1', 'fr-1'));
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
    const { result: nullCase } = renderHook(() => useRunEvents('org-1', null));
    expect(nullCase.current.runStatus).toBe('idle');
    const { result: idCase } = renderHook(() => useRunEvents('org-1', 'fr-1'));
    expect(idCase.current.runStatus).toBe('idle');
  });

  it('resets vertexStatus / vertexErrors / vertexOutputSummaries when flowRunId changes (no stale paint)', () => {
    // Regression for the "test run doesn't reset prior state" bug:
    // re-running a flow used to leave the previous run's node colors on
    // screen until the new SSE stream's first event landed. Now we reset
    // on every flowRunId transition.
    const { result, rerender } = renderHook(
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
    const { result } = renderHook(() => useRunEvents('org-1', 'fr-1'));
    const call = captured[0]!;
    act(() => {
      dispatch(call, 'run-started', { type: 'run-started', runId: 'fr-1', ts: 't' });
    });
    expect(result.current.runStatus).toBe('running');
  });

  it('flips runStatus on run-finished', () => {
    const { result } = renderHook(() => useRunEvents('org-1', 'fr-1'));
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
      const { result } = renderHook(() => useRunEvents('org-1', `fr-${apiStatus}`));
      const call = captured[captured.length - 1]!;
      act(() => {
        dispatch(call, 'run-finished', { type: 'run-finished', runId: `fr-${apiStatus}`, ts: 't', status: apiStatus });
      });
      expect(result.current.runStatus).toBe(expected);
    }
  });

  it('aborts the stream when flowRunId becomes null', () => {
    const { rerender } = renderHook(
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
    const { result } = renderHook(() => useRunEvents('org-1', 'fr-1', 'v-target'));
    expect(result.current.vertexStatus.get('v-target')).toBe('building');
  });

  it('seed is overridden when SSE delivers a real vertex status', () => {
    const { result } = renderHook(() => useRunEvents('org-1', 'fr-1', 'v-target'));
    expect(result.current.vertexStatus.get('v-target')).toBe('building');
    const call = captured[0]!;
    act(() => {
      dispatch(call, 'vertex-built', { type: 'vertex-built', runId: 'fr-1', vertexId: 'v-target', ts: 't' });
    });
    expect(result.current.vertexStatus.get('v-target')).toBe('built');
  });

  it('ignores seed when flowRunId is null', () => {
    const { result } = renderHook(() => useRunEvents('org-1', null, 'v-target'));
    expect(result.current.vertexStatus.size).toBe(0);
  });

  it('does not abort+reconnect the stream when seedBuildingVertexId changes', () => {
    const { rerender } = renderHook(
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
    const { result, rerender } = renderHook(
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
    const { result, rerender } = renderHook(
      ({ id }: { id: string }) => useRunEvents('org-1', id, 'v-target'),
      { initialProps: { id: 'fr-1' } },
    );
    expect(result.current.vertexStatus.get('v-target')).toBe('building');
    rerender({ id: 'fr-2' });
    expect(result.current.vertexStatus.get('v-target')).toBe('building');
  });

  it('preserves loop _finishedCount across a later loop-iteration-started', () => {
    const { result } = renderHook(() => useRunEvents('org-1', 'fr-1'));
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
    const { result } = renderHook(() => useRunEvents('org-1', 'fr-1'));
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
    const { result } = renderHook(() => useRunEvents('org-1', 'fr-1'));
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
    const { result } = renderHook(() => useRunEvents('org-1', 'fr-1', undefined, false));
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
    const { result } = renderHook(() => useRunEvents('org-1', 'fr-1'));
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
    const { result } = renderHook(() => useRunEvents('org-1', 'fr-1'));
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
  // Finding #4 — log_truncated marker structural discriminator + eviction.
  // -----------------------------------------------------------------------
  it('log_truncated event produces a kind:truncation entry with dropped count (no English string)', () => {
    const { result } = renderHook(() => useRunEvents('org-1', 'fr-1'));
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
    const { result } = renderHook(() => useRunEvents('org-1', 'fr-1'));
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
