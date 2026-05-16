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
}));

vi.mock('@/auth/authStore', () => ({
  useAuthStore: {
    getState: () => ({ accessToken: 'test-token', refreshAccessToken: vi.fn() }),
  },
}));

import { useRunEvents } from './useRunEvents';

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

  it('starts with runStatus idle when flowRunId is null', () => {
    const { result } = renderHook(() => useRunEvents('org-1', null));
    expect(result.current.runStatus).toBe('idle');
  });

  it('starts with runStatus running when flowRunId is set (before any SSE event arrives)', () => {
    // We optimistically flip to "running" the moment a flowRunId is mounted so
    // the UI doesn't briefly show stale "succeeded" / "failed" from the prior
    // run while waiting for the new SSE stream's first frame.
    const { result } = renderHook(() => useRunEvents('org-1', 'fr-1'));
    expect(result.current.runStatus).toBe('running');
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
    // carryover from fr-1; runStatus reflects the new run starting.
    expect(result.current.vertexStatus.size).toBe(0);
    expect(result.current.vertexErrors.size).toBe(0);
    expect(result.current.vertexOutputSummaries.size).toBe(0);
    expect(result.current.runStatus).toBe('running');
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

  it('records lastEventId from SSE frames', () => {
    const { result } = renderHook(() => useRunEvents('org-1', 'fr-1'));
    const call = captured[0]!;
    act(() => {
      dispatch(call, 'run-started', { type: 'run-started', runId: 'fr-1', ts: 't' }, '5-0');
    });
    expect(result.current.lastEventId).toBe('5-0');
  });
});
