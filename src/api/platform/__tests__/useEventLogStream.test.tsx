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
