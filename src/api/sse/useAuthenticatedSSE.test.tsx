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

import { useAuthenticatedSSE } from './useAuthenticatedSSE';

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

  it('disabled=false suppresses the connection', async () => {
    renderHook(() =>
      useAuthenticatedSSE({ url: '/x', onEvent: () => {}, enabled: false }),
    );
    // Give the effect a tick to (not) fire.
    await new Promise((r) => setTimeout(r, 5));
    expect(captured.length).toBe(0);
  });
});
