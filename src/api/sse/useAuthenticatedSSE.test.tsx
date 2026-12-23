import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

interface CapturedCall {
  url: string;
  init: {
    headers?: Record<string, string>;
    onopen?: (res: { ok: boolean; status: number; headers: { get: (k: string) => string | null } }) => Promise<void>;
    onmessage?: (ev: { event: string; data: string }) => void;
    onerror?: (err: unknown) => void;
    signal?: AbortSignal;
  };
}

const captured: CapturedCall[] = [];

vi.mock('@microsoft/fetch-event-source', () => ({
  fetchEventSource: vi.fn((url: string, init: CapturedCall['init']) => {
    captured.push({ url, init });
    return new Promise(() => {});
  }),
  EventStreamContentType: 'text/event-stream',
}));

const mockRefreshAccessToken = vi.fn().mockResolvedValue(undefined);

vi.mock('@/auth/authStore', () => ({
  useAuthStore: {
    getState: () => ({
      accessToken: 'initial-token',
      refreshAccessToken: mockRefreshAccessToken,
    }),
  },
}));

import { fetchEventSource } from '@microsoft/fetch-event-source';
import { useAuthenticatedSSE } from './useAuthenticatedSSE';
import { FatalError } from './authenticatedFetchEventSource';

function eventStreamResponse(status: number) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k: string) => (k === 'content-type' ? 'text/event-stream' : null) },
  };
}

describe('useAuthenticatedSSE', () => {
  beforeEach(() => {
    captured.length = 0;
    mockRefreshAccessToken.mockClear();
  });

  it('opens a stream with the access token in the Authorization header', async () => {
    renderHook(() =>
      useAuthenticatedSSE({ url: '/platform/health/events', onEvent: () => {} }),
    );
    await waitFor(() => expect(captured.length).toBe(1));
    expect(captured[0]!.url).toBe('/platform/health/events');
    expect(captured[0]!.init.headers?.Authorization).toBe('Bearer initial-token');
    expect(captured[0]!.init.headers?.Accept).toBe('text/event-stream');
  });

  it('reports connected status once onopen returns a valid event-stream response', async () => {
    const { result } = renderHook(() =>
      useAuthenticatedSSE({ url: '/platform/health/events', onEvent: () => {} }),
    );
    await waitFor(() => expect(captured.length).toBe(1));
    await captured[0]!.init.onopen!(eventStreamResponse(200));
    await waitFor(() => expect(result.current.status).toBe('connected'));
  });

  it('on 401, calls refreshAccessToken so the next reconnect carries the fresh token', async () => {
    renderHook(() =>
      useAuthenticatedSSE({ url: '/platform/health/events', onEvent: () => {} }),
    );
    await waitFor(() => expect(captured.length).toBe(1));
    await expect(captured[0]!.init.onopen!({
      ok: false,
      status: 401,
      headers: { get: () => null },
    })).rejects.toThrow(/auth refreshed/);
    expect(mockRefreshAccessToken).toHaveBeenCalled();
  });

  it('routes onmessage to the provided onEvent callback', async () => {
    const onEvent = vi.fn();
    renderHook(() =>
      useAuthenticatedSSE({ url: '/platform/health/events', onEvent }),
    );
    await waitFor(() => expect(captured.length).toBe(1));
    captured[0]!.init.onmessage!({ event: 'transition', data: '{"x":1}' });
    expect(onEvent).toHaveBeenCalledWith('transition', '{"x":1}');
  });

  it('enabled=false suppresses the connection', async () => {
    renderHook(() =>
      useAuthenticatedSSE({ url: '/x', onEvent: () => {}, enabled: false }),
    );
    // Give the effect a tick to (not) fire.
    await new Promise((r) => setTimeout(r, 5));
    expect(captured.length).toBe(0);
  });

  // web-07-F5: SSE hook reconnect/FatalError/cleanup paths.
  // NOTE on test approach: the captured `init` is from authenticatedFetchEventSource
  // (our wrapper), not from useAuthenticatedSSE directly. The wrapper's onerror
  // re-throws FatalError; the hook's onerror only sees non-fatal errors. We test
  // the hook's state transitions by observing the status changes caused by each.
  it('transitions to "reconnecting" on a non-fatal onerror', async () => {
    const { result } = renderHook(() =>
      useAuthenticatedSSE({ url: '/platform/health/events', onEvent: () => {} }),
    );
    await waitFor(() => expect(captured.length).toBe(1));
    // Call the wrapper's onerror with a transient error (not a FatalError).
    // The wrapper forwards non-FatalErrors to the hook's onerror which sets
    // status='reconnecting'.
    try {
      captured[0]!.init.onerror!(new Error('network flap'));
    } catch {
      // The wrapper may rethrow — ignore here; we only care about the status.
    }
    await waitFor(() => expect(result.current.status).toBe('reconnecting'));
  });

  it('onopen with a permanent 4xx (403) throws a FatalError (fail-closed)', async () => {
    // When onopen receives a non-retryable 4xx (e.g. 403), handleAuthedOpen throws
    // FatalError. The library is expected to NOT reconnect. We assert the FatalError
    // shape so the fail-closed contract is pinned. The hook's async IIFE catches
    // it and stops reconnecting; status eventually becomes 'error' via the real
    // library but the mock returns a pending Promise so we assert on the throw.
    renderHook(() =>
      useAuthenticatedSSE({ url: '/platform/health/events', onEvent: () => {} }),
    );
    await waitFor(() => expect(captured.length).toBe(1));
    // A 403 must throw a FatalError (fail-closed: no reconnect storm)
    await expect(
      captured[0]!.init.onopen!({
        ok: false,
        status: 403,
        headers: { get: () => null },
      })
    ).rejects.toThrow(FatalError);
  });

  it('says that it has given up after a 403, and does not go on connecting (web-923-04)', async () => {
    // As the library does it: what `onerror` throws ends the stream.
    vi.mocked(fetchEventSource).mockImplementationOnce(async (_url, init) => {
      try {
        await init.onopen!({ ok: false, status: 403, headers: new Headers() } as Response);
      } catch (err) {
        init.onerror!(err);
      }
    });
    const { result } = renderHook(() => useAuthenticatedSSE({ url: '/platform/event-log/stream', onEvent: () => {} }));
    await waitFor(() => expect(result.current.status).toBe('error'));
  });

  it('does not call onEvent after unmount (cleanup aborts connection)', async () => {
    const onEvent = vi.fn();
    const { unmount } = renderHook(() =>
      useAuthenticatedSSE({ url: '/platform/health/events', onEvent }),
    );
    await waitFor(() => expect(captured.length).toBe(1));
    // Unmount to trigger cleanup (sets cancelled=true, aborts controller)
    unmount();
    // Deliver a message AFTER unmount — should NOT fire onEvent because
    // the cancelled flag suppresses it.
    captured[0]!.init.onmessage!({ event: 'test', data: '{"x":2}' });
    expect(onEvent).not.toHaveBeenCalled();
  });
});
