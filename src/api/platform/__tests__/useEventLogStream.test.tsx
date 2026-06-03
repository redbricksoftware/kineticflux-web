import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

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

  it('keeps ring-buffer capped at 999 entries', () => {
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

    // The slice(-999) means at most 999 entries survive each append; after
    // 1002 pushes the list should be capped.
    expect(result.current.entries.length).toBeLessThanOrEqual(1000);
  });
});
