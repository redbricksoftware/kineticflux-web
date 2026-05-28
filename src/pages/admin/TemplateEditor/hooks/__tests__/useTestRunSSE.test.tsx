import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

interface CapturedCall {
  url: string;
  init: {
    headers?: Record<string, string>;
    onopen?: (res: { ok: boolean; status: number; headers: { get: (k: string) => string | null } }) => Promise<void>;
    onmessage?: (ev: { event: string; data: string }) => void;
    fetch?: typeof fetch;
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

vi.mock('@/auth/authStore', () => ({
  useAuthStore: { getState: () => ({ accessToken: 'tok', refreshAccessToken: vi.fn() }) },
}));

import { useTestRunSSE } from '../useTestRunSSE';

function eventStreamResponse(status: number) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k: string) => (k === 'content-type' ? 'text/event-stream' : null) },
  };
}

describe('useTestRunSSE', () => {
  beforeEach(() => {
    captured.length = 0;
  });

  it('opens a stream against the run events URL with the Bearer token', () => {
    renderHook(() => useTestRunSSE('org-1', 'run-1'));
    expect(captured[0]?.url).toContain('/organizations/org-1/runs/run-1/events');
    expect(captured[0]?.init.headers?.Authorization).toBe('Bearer tok');
  });

  it('does not open a stream when orgId or runId is null', () => {
    renderHook(() => useTestRunSSE(null, 'run-1'));
    expect(captured).toHaveLength(0);
  });

  it('flips status to open once connected', async () => {
    const { result } = renderHook(() => useTestRunSSE('org-1', 'run-1'));
    await act(async () => {
      await captured[0]!.init.onopen!(eventStreamResponse(200));
    });
    await waitFor(() => expect(result.current.status).toBe('open'));
  });

  it('accumulates parsed run events and ignores malformed frames', () => {
    const { result } = renderHook(() => useTestRunSSE('org-1', 'run-1'));
    act(() => {
      captured[0]!.init.onmessage!({ event: 'run-started', data: '{"type":"run-started"}' });
      captured[0]!.init.onmessage!({ event: 'bad', data: '{not json' });
      captured[0]!.init.onmessage!({ event: 'run-finished', data: '{"type":"run-finished"}' });
    });
    expect(result.current.events).toHaveLength(2);
  });
});
