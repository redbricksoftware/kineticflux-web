import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { UseEventLogStreamFilters } from '../useEventLogStream';

// Capture the onEvent callback passed to useAuthenticatedSSE so tests can
// invoke it directly to simulate incoming SSE frames.
type OnEventFn = (name: string, data: string) => void;

let capturedOnEvent: OnEventFn | null = null;
let capturedStatus = 'streaming';

vi.mock('../../../api/sse/useAuthenticatedSSE', () => ({
  useAuthenticatedSSE: vi.fn(({ onEvent }: { onEvent: OnEventFn }) => {
    capturedOnEvent = onEvent;
    return { status: capturedStatus };
  }),
}));

vi.mock('@/api/client', () => ({
  client: { get: vi.fn() },
}));

import { client } from '@/api/client';
import { useEventLogStream } from '../useEventLogStream';

beforeEach(() => {
  capturedOnEvent = null;
  capturedStatus = 'streaming';
  vi.clearAllMocks();
});

describe('useEventLogStream — SSE parse guard', () => {
  it('drops a malformed log frame and does not throw', () => {
    const { result } = renderHook(() => useEventLogStream({}));

    act(() => {
      capturedOnEvent!('log', 'NOT_VALID_JSON{{{{');
    });

    // Entry list stays empty — bad frame was skipped
    expect(result.current.entries).toHaveLength(0);
  });

  it('stream status remains live after a malformed log frame', () => {
    const { result } = renderHook(() => useEventLogStream({}));

    act(() => {
      capturedOnEvent!('log', 'BAD');
    });

    expect(result.current.status).toBe('streaming');
  });

  it('appends a well-formed log frame that follows a malformed one', () => {
    const goodRow = {
      platformEventLogId: 'evt-1',
      organizationId: 'org-1',
      actorUserId: 'user-1',
      actorEmail: 'a@b.com',
      eventName: 'flow.created',
      targetEntityType: null,
      targetEntityId: null,
      meta: null,
      redactionStatus: 'NONE',
      redactedAt: null,
      createdAt: new Date().toISOString(),
    };

    const { result } = renderHook(() => useEventLogStream({}));

    act(() => {
      capturedOnEvent!('log', '{{bad}}');
      capturedOnEvent!('log', JSON.stringify(goodRow));
    });

    expect(result.current.entries).toHaveLength(1);
    expect(result.current.entries[0]!.kind).toBe('log');
  });

  it('drops a malformed gap frame and does not throw', () => {
    const { result } = renderHook(() => useEventLogStream({}));

    act(() => {
      capturedOnEvent!('gap', 'NOT_VALID_JSON');
    });

    expect(result.current.entries).toHaveLength(0);
  });

  it('appends a well-formed gap frame', () => {
    const { result } = renderHook(() => useEventLogStream({}));

    act(() => {
      capturedOnEvent!('gap', JSON.stringify({ droppedCount: 5 }));
    });

    expect(result.current.entries).toHaveLength(1);
    expect(result.current.entries[0]!.kind).toBe('gap');
    if (result.current.entries[0]!.kind === 'gap') {
      expect(result.current.entries[0]!.droppedCount).toBe(5);
    }
  });

  // web-05-F3: the ring-buffer slice is slice(-999), which keeps the last 999
  // OLD entries then appends 1 new entry → max 1000 per append, stabilizing at
  // exactly 1000 after the buffer saturates.  The previous test name said "999"
  // and asserted toBeLessThanOrEqual(1000) — both were imprecise and would not
  // catch an off-by-one regression that dropped the slice entirely.
  it('keeps ring-buffer capped at exactly 1000 entries after saturation', () => {
    const goodRow = {
      platformEventLogId: 'evt-x',
      organizationId: 'org-1',
      actorUserId: 'u',
      actorEmail: 'x@y.com',
      eventName: 'e',
      targetEntityType: null,
      targetEntityId: null,
      meta: null,
      redactionStatus: 'NONE',
      redactedAt: null,
      createdAt: new Date().toISOString(),
    };

    const { result } = renderHook(() => useEventLogStream({}));

    act(() => {
      for (let i = 0; i < 1002; i++) {
        capturedOnEvent!('log', JSON.stringify({ ...goodRow, platformEventLogId: `evt-${i}` }));
      }
    });

    // After 1002 pushes:  slice(-999) keeps 999, + 1 new = 1000 per iteration.
    // The exact cap is 1000 — toBe() catches off-by-one regressions.
    expect(result.current.entries.length).toBe(1000);
  });

  // WEB-BUG-003: useAuthenticatedSSE restarts the stream on a filter change
  // (keyed on JSON.stringify(filters)), but `entries` used to only ever
  // append — rows captured under the OLD filter stayed rendered mixed in
  // with the newly-arriving filtered rows.
  it('clears entries when the filter changes', () => {
    const goodRow = {
      platformEventLogId: 'evt-1',
      organizationId: 'org-1',
      actorUserId: 'user-1',
      actorEmail: 'a@b.com',
      eventName: 'flow.created',
      targetEntityType: null,
      targetEntityId: null,
      meta: null,
      redactionStatus: 'NONE',
      redactedAt: null,
      createdAt: new Date().toISOString(),
    };

    const { result, rerender } = renderHook(
      (filters: UseEventLogStreamFilters) => useEventLogStream(filters),
      { initialProps: { eventName: 'flow.created' } },
    );

    act(() => {
      capturedOnEvent!('log', JSON.stringify(goodRow));
    });
    expect(result.current.entries).toHaveLength(1);

    rerender({ eventName: 'flow.deleted' });

    expect(result.current.entries).toHaveLength(0);
  });

  it('does not clear entries on a re-render with the same filter', () => {
    const goodRow = {
      platformEventLogId: 'evt-1',
      organizationId: 'org-1',
      actorUserId: 'user-1',
      actorEmail: 'a@b.com',
      eventName: 'flow.created',
      targetEntityType: null,
      targetEntityId: null,
      meta: null,
      redactionStatus: 'NONE',
      redactedAt: null,
      createdAt: new Date().toISOString(),
    };

    const { result, rerender } = renderHook(
      (filters: UseEventLogStreamFilters) => useEventLogStream(filters),
      { initialProps: { eventName: 'flow.created' } },
    );

    act(() => {
      capturedOnEvent!('log', JSON.stringify(goodRow));
    });
    expect(result.current.entries).toHaveLength(1);

    // Same filter values, but a NEW object identity — filterKey (a JSON
    // string) is unchanged, so entries must survive.
    rerender({ eventName: 'flow.created' });

    expect(result.current.entries).toHaveLength(1);
  });
});

/**
 * ADR 2026-08-02 (P5): the tail is now fed by Redis pub/sub, which is
 * fire-and-forget — rows published while this connection was down are gone and
 * the wire says nothing about it (the `gap` frame only counts the server's own
 * per-tick backpressure drops). Every reconnect must pull the last page back.
 */
describe('useEventLogStream — reconnect recovery', () => {
  const NO_FILTERS: UseEventLogStreamFilters = {};

  function makeRow(id: string, eventName = 'flow.created') {
    return {
      id,
      occurredAt: new Date().toISOString(),
      eventName,
      organizationId: null,
      organization: null,
      actorUserId: null,
      actor: null,
      redactionStatus: 'redacted',
      payload: {},
      impersonationSessionId: null,
    };
  }

  const mockGet = client.get as ReturnType<typeof vi.fn>;

  beforeEach(() => {
    capturedStatus = 'connecting';
    mockGet.mockReset();
  });

  it('refetches the last page when the stream reconnects', async () => {
    mockGet.mockResolvedValue({ data: { items: [makeRow('evt-2'), makeRow('evt-1')], nextCursor: null } });
    const { result, rerender } = renderHook(() => useEventLogStream(NO_FILTERS));

    capturedStatus = 'reconnecting';
    rerender();
    capturedStatus = 'connected';
    await act(async () => {
      rerender();
    });

    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(mockGet.mock.calls[0]![0]).toBe('/platform/event-log');
    // Oldest-first, so the recovered rows read in the same direction as live ones.
    expect(result.current.entries.map((e) => (e.kind === 'log' ? e.row.id : 'gap'))).toEqual(['evt-1', 'evt-2']);
  });

  it('does NOT refetch on the first connect — a tail starts empty by design', async () => {
    mockGet.mockResolvedValue({ data: { items: [makeRow('evt-1')], nextCursor: null } });
    const { result, rerender } = renderHook(() => useEventLogStream(NO_FILTERS));

    capturedStatus = 'connected';
    await act(async () => {
      rerender();
    });

    expect(mockGet).not.toHaveBeenCalled();
    expect(result.current.entries).toHaveLength(0);
  });

  it('does not duplicate rows the tail already received live', async () => {
    mockGet.mockResolvedValue({ data: { items: [makeRow('evt-2'), makeRow('evt-1')], nextCursor: null } });
    const { result, rerender } = renderHook(() => useEventLogStream(NO_FILTERS));

    act(() => {
      capturedOnEvent!('log', JSON.stringify(makeRow('evt-1')));
    });

    capturedStatus = 'reconnecting';
    rerender();
    capturedStatus = 'connected';
    await act(async () => {
      rerender();
    });

    expect(result.current.entries.map((e) => (e.kind === 'log' ? e.row.id : 'gap'))).toEqual(['evt-1', 'evt-2']);
  });

  it('passes the active filters to the recovery fetch', async () => {
    mockGet.mockResolvedValue({ data: { items: [], nextCursor: null } });
    const filters: UseEventLogStreamFilters = { eventName: 'flow.*', organizationId: 'org-1' };
    const { rerender } = renderHook(() => useEventLogStream(filters));

    capturedStatus = 'reconnecting';
    rerender();
    capturedStatus = 'connected';
    await act(async () => {
      rerender();
    });

    expect(mockGet.mock.calls[0]![1]).toMatchObject({ params: { eventName: 'flow.*', organizationId: 'org-1' } });
  });

  it('leaves the tail intact when the recovery fetch fails', async () => {
    mockGet.mockRejectedValue(new Error('network'));
    const { result, rerender } = renderHook(() => useEventLogStream(NO_FILTERS));

    act(() => {
      capturedOnEvent!('log', JSON.stringify(makeRow('evt-1')));
    });

    capturedStatus = 'reconnecting';
    rerender();
    capturedStatus = 'connected';
    await act(async () => {
      rerender();
    });

    expect(result.current.entries).toHaveLength(1);
  });
});
