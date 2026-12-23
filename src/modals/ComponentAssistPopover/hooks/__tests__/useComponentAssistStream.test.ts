import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

// ---------------------------------------------------------------------------
// fetchEventSource mock — captures calls so tests can inspect config and
// invoke lifecycle callbacks (onopen, onerror) manually.
// ---------------------------------------------------------------------------
interface CapturedCall {
  url: string;
  init: {
    method?: string;
    headers?: Record<string, string>;
    onopen?: (res: { ok: boolean; status: number; headers: { get: (k: string) => string | null } }) => Promise<void>;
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

const mockRefreshAccessToken = vi.fn().mockResolvedValue('refreshed-token');

vi.mock('@/auth/authStore', () => ({
  useAuthStore: {
    getState: () => ({
      accessToken: 'initial-token',
      refreshAccessToken: mockRefreshAccessToken,
    }),
  },
}));

const mockSetStreaming = vi.fn();
const mockSetError = vi.fn();
vi.mock('../../../../stores/componentAssistStore', () => ({
  useComponentAssistStore: {
    getState: () => ({
      abortController: null,
      setAbortController: vi.fn(),
      setStreaming: mockSetStreaming,
      setProposal: vi.fn(),
      setError: mockSetError,
    }),
  },
}));

import { useComponentAssistStream } from '../useComponentAssistStream';

beforeEach(() => {
  captured.length = 0;
  mockRefreshAccessToken.mockClear();
  mockSetStreaming.mockClear();
  mockSetError.mockClear();
});

function fakeResponse(status: number, contentType = 'text/event-stream') {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.reject(new SyntaxError('no body')),
    headers: { get: (k: string) => (k === 'content-type' ? contentType : null) },
  };
}

describe('useComponentAssistStream', () => {
  it('POSTs to the component-assist stream URL with the Bearer header', async () => {
    const { result } = renderHook(() => useComponentAssistStream('org-1', 'flow-1'));
    await act(async () => {
      void result.current('v-1', 'tweak this');
    });
    expect(captured[0]?.url).toContain('/organizations/org-1/flows/flow-1/component-assist/stream');
    expect(captured[0]?.init.method).toBe('POST');
    expect(captured[0]?.init.headers?.Authorization).toBe('Bearer initial-token');
  });

  it('onopen resolves silently for 200 text/event-stream', async () => {
    const { result } = renderHook(() => useComponentAssistStream('org-1', 'flow-1'));
    await act(async () => {
      void result.current('v-1', 'tweak this');
    });
    const { onopen } = captured[0]!.init;
    await expect(onopen!(fakeResponse(200))).resolves.toBeUndefined();
  });

  it('onopen calls refreshAccessToken and throws RetriableError on 401', async () => {
    const { result } = renderHook(() => useComponentAssistStream('org-1', 'flow-1'));
    await act(async () => {
      void result.current('v-1', 'tweak this');
    });
    const { onopen } = captured[0]!.init;
    await expect(onopen!(fakeResponse(401))).rejects.toThrow('auth refreshed, retry');
    expect(mockRefreshAccessToken).toHaveBeenCalledOnce();
    // A 401 retry must NOT land as a terminal STREAM_ERROR. setError(null) is
    // called once at consume() start to clear prior state; assert it was never
    // called with an actual error object.
    const errorCalls = mockSetError.mock.calls.filter(([arg]) => arg != null);
    expect(errorCalls).toHaveLength(0);
  });

  it('onopen throws FatalError (non-retryable) for non-401 4xx', async () => {
    const { result } = renderHook(() => useComponentAssistStream('org-1', 'flow-1'));
    await act(async () => {
      void result.current('v-1', 'tweak this');
    });
    const { onopen } = captured[0]!.init;
    await expect(onopen!(fakeResponse(403))).rejects.toMatchObject({ code: 'tool_permission_denied' });
    expect(mockRefreshAccessToken).not.toHaveBeenCalled();
  });

  it('onopen throws for 5xx, see streamEnd.test.ts', async () => {
    const { result } = renderHook(() => useComponentAssistStream('org-1', 'flow-1'));
    await act(async () => {
      void result.current('v-1', 'tweak this');
    });
    const { onopen } = captured[0]!.init;
    await expect(onopen!(fakeResponse(503))).rejects.toMatchObject({ code: 'STREAM_ERROR' });
    expect(mockRefreshAccessToken).not.toHaveBeenCalled();
  });
});
