import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

// Mock the underlying SSE library so we can capture the headers the wrapper
// seeds and drive the lifecycle callbacks (onopen for the 401-refresh path).
interface CapturedCall {
  url: string;
  init: {
    headers?: Record<string, string>;
    fetch?: typeof fetch;
    onopen?: (res: { ok: boolean; status: number; headers: { get: (k: string) => string | null } }) => Promise<void>;
    onmessage?: (ev: { event: string; data: string; id?: string }) => void;
    signal?: AbortSignal;
  };
}
const captured: CapturedCall[] = [];

vi.mock('@microsoft/fetch-event-source', () => ({
  fetchEventSource: vi.fn((url: string, init: CapturedCall['init']) => {
    captured.push({ url, init });
    return new Promise<void>(() => {});
  }),
  EventStreamContentType: 'text/event-stream',
}));

const mockRefreshAccessToken = vi.fn().mockResolvedValue('refreshed-token');
vi.mock('@/auth/authStore', () => ({
  useAuthStore: {
    getState: () => ({
      accessToken: 'initial-token',
      refreshAccessToken: mockRefreshAccessToken,
    }),
  },
}));

import { useVaultEventSource } from './vaultEvents';

function fakeResponse(status: number, contentType = 'text/event-stream') {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k: string) => (k === 'content-type' ? contentType : null) },
  };
}

describe('useVaultEventSource', () => {
  beforeEach(() => {
    captured.length = 0;
    mockRefreshAccessToken.mockClear();
  });

  it('does not open a stream when disabled or orgId is missing', () => {
    renderHook(() => useVaultEventSource('org-1', false, () => {}));
    renderHook(() => useVaultEventSource('', true, () => {}));
    expect(captured).toHaveLength(0);
  });

  it('opens an authenticated stream carrying Authorization: Bearer', async () => {
    renderHook(() => useVaultEventSource('org-1', true, () => {}));
    await waitFor(() => expect(captured).toHaveLength(1));
    expect(captured[0]!.url).toContain('/organizations/org-1/vault/events');
    expect(captured[0]!.init.headers?.Authorization).toBe('Bearer initial-token');
  });

  it('refreshes the access token on a 401 open', async () => {
    renderHook(() => useVaultEventSource('org-1', true, () => {}));
    await waitFor(() => expect(captured).toHaveLength(1));
    const { onopen } = captured[0]!.init;
    await expect(onopen!(fakeResponse(401))).rejects.toThrow(/auth refreshed/);
    expect(mockRefreshAccessToken).toHaveBeenCalledOnce();
  });

  it('dispatches known vault events to the handler tagged with their type', async () => {
    const onEvent = vi.fn();
    renderHook(() => useVaultEventSource('org-1', true, onEvent));
    await waitFor(() => expect(captured).toHaveLength(1));
    const { onmessage } = captured[0]!.init;
    act(() => {
      onmessage!({ event: 'rotation.progress', data: JSON.stringify({ operationId: 'op-1', timestamp: 't', pct: 50 }) });
      // Unknown event types are ignored.
      onmessage!({ event: 'something.else', data: '{}' });
      // Malformed payloads are swallowed.
      onmessage!({ event: 'rotation.completed', data: '{not json' });
    });
    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(onEvent).toHaveBeenCalledWith(expect.objectContaining({ type: 'rotation.progress', operationId: 'op-1', pct: 50 }));
  });
});
