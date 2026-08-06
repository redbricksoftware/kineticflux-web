import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

// ---------------------------------------------------------------------------
// fetchEventSource mock — captures calls so tests can inspect config and
// invoke lifecycle callbacks (onopen, onmessage, onerror) manually.
// ---------------------------------------------------------------------------
interface CapturedCall {
  url: string;
  init: {
    headers?: Record<string, string>;
    fetch?: typeof fetch;
    onopen?: (res: { ok: boolean; status: number; headers: { get: (k: string) => string | null } }) => Promise<void>;
    onmessage?: (ev: { event: string; data: string; id?: string }) => void;
    onerror?: (err: unknown) => void;
    signal?: AbortSignal;
  };
}

const captured: CapturedCall[] = [];
// Resolver per captured call. `fetchEventSource` RESOLVES (never rejects) when
// the caller aborts externally, so tests that exercise the post-stream
// `finally` block — including the stale-successor race — need to settle an
// earlier call's promise on demand, after a later call has already started.
const settle: Array<() => void> = [];

vi.mock('@microsoft/fetch-event-source', () => ({
  fetchEventSource: vi.fn((url: string, init: CapturedCall['init']) => {
    captured.push({ url, init });
    return new Promise<void>((resolve) => {
      settle.push(resolve);
    });
  }),
}));

const mockRefreshAccessToken = vi.fn().mockResolvedValue(undefined);
// Mutable so tests can simulate a refresh rotating the token (WEB-BUG-005:
// the fix reads this LIVE via a custom fetch, not a one-time header snapshot).
let mockAccessToken = 'initial-token';

vi.mock('@/auth/authStore', () => ({
  useAuthStore: {
    getState: () => ({
      get accessToken() {
        return mockAccessToken;
      },
      refreshAccessToken: mockRefreshAccessToken,
    }),
  },
}));

// assistantStore — provide minimal state so consume() doesn't throw.
// Stable spies on setStreaming let tests assert that abort() clears the
// streaming state. The previous mock recreated spies on every getState() call
// which made that assertion impossible.
//
// `streaming` is STATEFUL (setStreaming writes it back), not pinned to null:
// the hook's `finally` reads the live value to decide whether to clear it, so
// a hard-coded null made every path through that branch untestable.
type StreamingState = { messageId: string; pendingFormCallId: string | null } | null;
const storeState: {
  streaming: StreamingState;
  appendMessage: ReturnType<typeof vi.fn>;
  updateMessage: ReturnType<typeof vi.fn>;
  setStreaming: (s: StreamingState) => void;
  addCost: ReturnType<typeof vi.fn>;
  setLatestFlowSnapshot: ReturnType<typeof vi.fn>;
} = {
  streaming: null,
  appendMessage: vi.fn(),
  updateMessage: vi.fn(),
  setStreaming: (s: StreamingState) => {
    storeState.streaming = s;
  },
  addCost: vi.fn(),
  setLatestFlowSnapshot: vi.fn(),
};
const mockSetStreaming = vi.fn((s: StreamingState) => {
  storeState.streaming = s;
});
const mockAppendMessage = storeState.appendMessage;
const mockUpdateMessage = storeState.updateMessage;
const mockAddCost = storeState.addCost;
storeState.setStreaming = mockSetStreaming;
vi.mock('../../../stores/assistantStore', () => ({
  useAssistantStore: {
    getState: () => storeState,
  },
}));

vi.mock('../../../api/assist', () => ({
  messagesUrl: (orgId: string, flowId: string) =>
    `/organizations/${orgId}/flows/${flowId}/assist/messages`,
}));

const mockReportError = vi.fn();
vi.mock('@/lib/reportError', () => ({
  reportError: (input: unknown) => mockReportError(input),
}));

// useQueryClient stub — the hook invalidates the connector-instances query on a
// create_connector_instance tool-result (matches the TestHeader.test.tsx pattern).
const { mockInvalidateQueries } = vi.hoisted(() => ({ mockInvalidateQueries: vi.fn() }));
vi.mock('@tanstack/react-query', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, useQueryClient: () => ({ invalidateQueries: mockInvalidateQueries }) };
});

import { useAssistStream } from '../hooks/useAssistStream';
import { resetAssistStreamRegistry } from '../hooks/assistStreamRegistry';
import { AssistToolNameENUM } from '../../../api/assist/types';
import { connectorInstancesQueryKey } from '@/api/connectors/useConnectorInstances';
import { ASSIST_MESSAGE_MAX_TEXT_LENGTH } from '@/lib/assistMessageLimits';

beforeEach(() => {
  captured.length = 0;
  settle.length = 0;
  storeState.streaming = null;
  resetAssistStreamRegistry();
  mockAccessToken = 'initial-token';
  mockRefreshAccessToken.mockClear();
  mockRefreshAccessToken.mockResolvedValue(undefined);
  mockSetStreaming.mockClear();
  mockAppendMessage.mockClear();
  mockUpdateMessage.mockClear();
  mockAddCost.mockClear();
  mockReportError.mockClear();
  mockInvalidateQueries.mockClear();
});

// ---------------------------------------------------------------------------
// Helper to build a fake Response-like object for onopen
// ---------------------------------------------------------------------------
function fakeResponse(status: number, contentType = 'text/event-stream') {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k: string) => (k === 'content-type' ? contentType : null) },
  };
}

describe('useAssistStream', () => {
  it('exports sendUserText, submitForm, and abort', () => {
    const { result } = renderHook(() => useAssistStream('org-1', 'flow-1'));
    expect(typeof result.current.sendUserText).toBe('function');
    expect(typeof result.current.submitForm).toBe('function');
    expect(typeof result.current.abort).toBe('function');
  });

  it('opens SSE against the correct URL', async () => {
    const { result } = renderHook(() => useAssistStream('org-1', 'flow-1'));
    await act(async () => {
      void result.current.sendUserText('hello');
    });
    expect(captured[0]?.url).toContain('/organizations/org-1/flows/flow-1/assist/messages');
  });

  // The static header object is snapshotted ONCE by fetch-event-source and
  // replayed on every reconnect, so Authorization must NOT live there — a
  // logout that clears the token would otherwise keep replaying the dead
  // Bearer. authedFetch (below) is the only thing that sets it.
  it('does NOT snapshot Authorization into the reused header object', async () => {
    const { result } = renderHook(() => useAssistStream('org-1', 'flow-1'));
    await act(async () => {
      void result.current.sendUserText('hello');
    });
    expect(captured[0]?.init.headers?.Authorization).toBeUndefined();
    expect(captured[0]?.init.headers?.['Content-Type']).toBe('application/json');
  });

  // WEB-BUG-005: fetch-event-source snapshots `headers` once and reuses it on
  // every reconnect. A custom `fetch` re-reads the live token per request so
  // the 401->refresh->retry cycle carries the freshly-refreshed Bearer
  // instead of looping with the stale one forever.
  it('passes a custom fetch that re-reads the live access token on every call', async () => {
    const { result } = renderHook(() => useAssistStream('org-1', 'flow-1'));
    await act(async () => {
      void result.current.sendUserText('hello');
    });
    const { fetch: authedFetch } = captured[0]!.init;
    expect(authedFetch).toBeTypeOf('function');

    const realFetch = vi.fn().mockResolvedValue(new Response(null));
    vi.stubGlobal('fetch', realFetch);
    try {
      await authedFetch!('http://x/events', { headers: {} });
      expect(new Headers(realFetch.mock.calls[0]![1].headers).get('Authorization')).toBe(
        'Bearer initial-token',
      );

      // Simulate a refresh rotating the token, then call authedFetch again —
      // it must pick up the NEW token, not replay the one captured at the
      // initial fetchEventSource(...) call.
      mockAccessToken = 'refreshed-token';
      await authedFetch!('http://x/events', { headers: {} });
      expect(new Headers(realFetch.mock.calls[1]![1].headers).get('Authorization')).toBe(
        'Bearer refreshed-token',
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('onopen resolves silently for 200 text/event-stream', async () => {
    const { result } = renderHook(() => useAssistStream('org-1', 'flow-1'));
    await act(async () => {
      void result.current.sendUserText('hello');
    });
    const { onopen } = captured[0]!.init;
    await expect(onopen!(fakeResponse(200))).resolves.toBeUndefined();
  });

  it('onopen calls refreshAccessToken and throws RetriableError on 401', async () => {
    const { result } = renderHook(() => useAssistStream('org-1', 'flow-1'));
    await act(async () => {
      void result.current.sendUserText('hello');
    });
    const { onopen } = captured[0]!.init;
    await expect(onopen!(fakeResponse(401))).rejects.toThrow('auth refreshed, retry');
    expect(mockRefreshAccessToken).toHaveBeenCalledOnce();
  });

  it('onopen throws FatalError (non-retryable) for non-401 4xx', async () => {
    const { result } = renderHook(() => useAssistStream('org-1', 'flow-1'));
    await act(async () => {
      void result.current.sendUserText('hello');
    });
    const { onopen } = captured[0]!.init;
    await expect(onopen!(fakeResponse(403))).rejects.toThrow('SSE rejected: 403');
    expect(mockRefreshAccessToken).not.toHaveBeenCalled();
  });

  it('onopen throws RetriableError for 5xx', async () => {
    const { result } = renderHook(() => useAssistStream('org-1', 'flow-1'));
    await act(async () => {
      void result.current.sendUserText('hello');
    });
    const { onopen } = captured[0]!.init;
    await expect(onopen!(fakeResponse(503))).rejects.toThrow('SSE non-OK: 503');
    expect(mockRefreshAccessToken).not.toHaveBeenCalled();
  });

  it('onerror re-throws when error is FatalError', async () => {
    const { result } = renderHook(() => useAssistStream('org-1', 'flow-1'));
    await act(async () => {
      void result.current.sendUserText('hello');
    });
    const { onerror } = captured[0]!.init;
    // FatalError is not exported but we can verify by name from the thrown error
    // Trigger it by passing something that looks like a FatalError via onopen
    const { onopen } = captured[0]!.init;
    let fatalErr: unknown;
    try {
      await onopen!(fakeResponse(403));
    } catch (e) {
      fatalErr = e;
    }
    expect(fatalErr).toBeDefined();
    expect((fatalErr as Error).message).toContain('SSE rejected');
    // onerror should rethrow it
    expect(() => onerror!(fatalErr)).toThrow('SSE rejected');
  });

  it('onerror does not throw for generic network errors (allows library retry)', async () => {
    const { result } = renderHook(() => useAssistStream('org-1', 'flow-1'));
    await act(async () => {
      void result.current.sendUserText('hello');
    });
    const { onerror } = captured[0]!.init;
    // A plain Error (network glitch) should not throw — returns undefined
    expect(() => onerror!(new Error('network failure'))).not.toThrow();
  });

  it('abort() aborts the in-flight SSE signal and clears streaming state', async () => {
    const { result } = renderHook(() => useAssistStream('org-1', 'flow-1'));
    await act(async () => {
      void result.current.sendUserText('hello');
    });
    const signal = captured[0]?.init.signal;
    expect(signal).toBeDefined();
    expect(signal!.aborted).toBe(false);

    act(() => {
      result.current.abort();
    });

    expect(signal!.aborted).toBe(true);
    expect(mockSetStreaming).toHaveBeenLastCalledWith(null);
  });

  // WEB-PERF-003: closing the panel unmounts Composer (and this hook) without
  // aborting the in-flight controller — the SSE stream (openWhenHidden:true)
  // kept running and mutating the global store with no UI attached.
  //
  // BUG-QA-1/A1: the abort is now DEFERRED by one macrotask so React
  // StrictMode's synchronous unmount->remount does not kill a turn dispatched
  // by the first mount (see Composer.strictMode.test.tsx). The contract this
  // test guards is unchanged — a real unmount still aborts — it just settles a
  // tick later, so the assertion has to wait for that tick.
  it('aborts the in-flight SSE signal on unmount (deferred by one macrotask)', async () => {
    const { result, unmount } = renderHook(() => useAssistStream('org-1', 'flow-1'));
    await act(async () => {
      void result.current.sendUserText('hello');
    });
    const signal = captured[0]?.init.signal;
    expect(signal).toBeDefined();
    expect(signal!.aborted).toBe(false);

    unmount();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(signal!.aborted).toBe(true);
  });

  it('onmessage swallows a malformed frame and still processes the next valid frame', async () => {
    const { result } = renderHook(() => useAssistStream('org-1', 'flow-1'));
    await act(async () => {
      void result.current.sendUserText('hello');
    });
    const { onmessage } = captured[0]!.init;
    expect(onmessage).toBeDefined();

    // A malformed JSON frame must not throw out of onmessage...
    expect(() =>
      onmessage!({ event: 'text-delta', data: '{not json' }),
    ).not.toThrow();
    // ...and must be reported, not silently dropped.
    expect(mockReportError).toHaveBeenCalledOnce();
    expect(mockReportError.mock.calls[0]![0]).toMatchObject({
      boundary: 'stream',
      toast: false,
    });

    // A subsequent valid frame is still processed.
    mockUpdateMessage.mockClear();
    act(() => {
      onmessage!({
        event: 'text-delta',
        data: JSON.stringify({ messageId: 'm-1', delta: 'hi' }),
      });
    });
    expect(mockUpdateMessage).toHaveBeenCalled();
  });

  it('invalidates the connector-instances cache on a create_connector_instance tool-result', async () => {
    const { result } = renderHook(() => useAssistStream('org-1', 'flow-1'));
    await act(async () => {
      void result.current.sendUserText('add an ADP node');
    });
    const { onmessage } = captured[0]!.init;
    act(() => {
      onmessage!({ event: 'tool-call', data: JSON.stringify({ messageId: 'm-1', callId: 'c-ci', toolName: AssistToolNameENUM.CREATE_CONNECTOR_INSTANCE, args: {} }) });
      onmessage!({ event: 'tool-result', data: JSON.stringify({ messageId: 'm-1', callId: 'c-ci', result: { connectorInstanceId: 'ci-1', name: 'ADP', vendor: 'adp' } }) });
    });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: connectorInstancesQueryKey('org-1') });
  });

  it('starts a NEW message when the server messageId changes mid-stream (resume echo → assistant form-prompt)', async () => {
    const { result } = renderHook(() => useAssistStream('org-1', 'flow-1'));
    await act(async () => {
      void result.current.submitForm('c-picker', { adp_connection: '__assist_create_new_connection__' });
    });
    const { onmessage } = captured[0]!.init;
    act(() => {
      // A resumed turn emits the TOOL form-submission echo FIRST (its own message id)...
      onmessage!({ event: 'form-submission', data: JSON.stringify({ messageId: 'tool-msg', callId: 'c-picker', values: { adp_connection: '__assist_create_new_connection__' } }) });
      // ...then the assistant credential form-prompt under a DIFFERENT message id.
      onmessage!({ event: 'form-prompt', data: JSON.stringify({ messageId: 'assistant-msg', callId: 'c-creds', form: { title: 'ADP Credentials', fields: [] } }) });
    });
    // Two distinct messages were appended (echo + assistant), not collapsed into one.
    const appendedIds = mockAppendMessage.mock.calls.map((c) => (c[0] as { id: string }).id);
    expect(appendedIds).toContain('tool-msg');
    expect(appendedIds).toContain('assistant-msg');
    // The form-prompt pending state is keyed off the REAL assistant message id, so the
    // rendered FormPromptBlock POSTs the correct messageId to secret-from-form (the bug:
    // it inherited the echo's id and 404'd).
    expect(mockSetStreaming).toHaveBeenLastCalledWith({ messageId: 'assistant-msg', pendingFormCallId: 'c-creds' });
  });

  it('does NOT invalidate the connector-instances cache for an unrelated tool-result', async () => {
    const { result } = renderHook(() => useAssistStream('org-1', 'flow-1'));
    await act(async () => {
      void result.current.sendUserText('search components');
    });
    const { onmessage } = captured[0]!.init;
    act(() => {
      onmessage!({ event: 'tool-call', data: JSON.stringify({ messageId: 'm-1', callId: 'c-x', toolName: AssistToolNameENUM.SEARCH_COMPONENTS, args: {} }) });
      onmessage!({ event: 'tool-result', data: JSON.stringify({ messageId: 'm-1', callId: 'c-x', result: { items: [] } }) });
    });
    expect(mockInvalidateQueries).not.toHaveBeenCalled();
  });

  // Hard guard at the single send choke point: svc rejects text > the limit with
  // a 400 the SSE layer would surface as an opaque stream_fatal. The composer
  // blocks this proactively, but the auto-send drain of the composer draft and
  // the build-seed path call sendUserText directly — this covers them.
  it('sendUserText blocks over-limit text: no SSE POST, appends a message_too_long error', () => {
    const { result } = renderHook(() => useAssistStream('org-1', 'flow-1'));
    act(() => {
      void result.current.sendUserText('a'.repeat(ASSIST_MESSAGE_MAX_TEXT_LENGTH + 1));
    });
    expect(captured).toHaveLength(0);
    expect(mockAppendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        blocks: expect.arrayContaining([expect.objectContaining({ kind: 'error', code: 'message_too_long' })]),
      }),
    );
  });

  it('sendUserText sends text exactly at the limit (POSTs once)', () => {
    const { result } = renderHook(() => useAssistStream('org-1', 'flow-1'));
    act(() => {
      void result.current.sendUserText('a'.repeat(ASSIST_MESSAGE_MAX_TEXT_LENGTH));
    });
    expect(captured).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Cross-instance abort (F1)
//
// The hook is instantiated INDEPENDENTLY by Composer, FormPromptBlock and
// ConfirmationBlock — all against the same (orgId, flowId). With one
// AbortController per React instance, a stream started by a form submission was
// invisible to Composer: Stop aborted its own null ref and nulled `streaming`,
// leaving the real stream running (and billing) with the composer unlocked, and
// the next send opened a SECOND concurrent stream that the same-instance
// abort-previous defense could not reach — the exact store-corruption scenario
// that defense exists to prevent.
// ---------------------------------------------------------------------------
describe('useAssistStream — cross-instance stream ownership', () => {
  it('abort() on one instance aborts a stream started by another instance', async () => {
    const formBlock = renderHook(() => useAssistStream('org-1', 'flow-1'));
    const composer = renderHook(() => useAssistStream('org-1', 'flow-1'));

    await act(async () => {
      void formBlock.result.current.submitForm('c-1', { apiKey: 'x' });
    });
    expect(captured).toHaveLength(1);
    const signal = captured[0]!.init.signal!;
    expect(signal.aborted).toBe(false);

    act(() => {
      composer.result.current.abort();
    });

    expect(signal.aborted).toBe(true);
  });

  it('a send from one instance aborts the in-flight stream of another instance', async () => {
    const formBlock = renderHook(() => useAssistStream('org-1', 'flow-1'));
    const composer = renderHook(() => useAssistStream('org-1', 'flow-1'));

    await act(async () => {
      void formBlock.result.current.submitForm('c-1', { apiKey: 'x' });
    });
    const firstSignal = captured[0]!.init.signal!;

    await act(async () => {
      void composer.result.current.sendUserText('follow-up');
    });

    expect(captured).toHaveLength(2);
    expect(firstSignal.aborted).toBe(true);
    expect(captured[1]!.init.signal!.aborted).toBe(false);
  });

  it('streams for a DIFFERENT flow are untouched by this flow\'s abort', async () => {
    const flowA = renderHook(() => useAssistStream('org-1', 'flow-1'));
    const flowB = renderHook(() => useAssistStream('org-1', 'flow-2'));

    await act(async () => {
      void flowA.result.current.sendUserText('a');
    });
    await act(async () => {
      void flowB.result.current.sendUserText('b');
    });
    const signalA = captured[0]!.init.signal!;
    const signalB = captured[1]!.init.signal!;

    act(() => {
      flowA.result.current.abort();
    });

    expect(signalA.aborted).toBe(true);
    expect(signalB.aborted).toBe(false);
  });

  it('unmounting ONE of several mounted instances does not abort the shared stream', async () => {
    const composer = renderHook(() => useAssistStream('org-1', 'flow-1'));
    const formBlock = renderHook(() => useAssistStream('org-1', 'flow-1'));

    await act(async () => {
      void composer.result.current.sendUserText('hello');
    });
    const signal = captured[0]!.init.signal!;

    // The form block disappears from the thread (its message was replaced) —
    // the composer is still mounted and the turn must keep running.
    formBlock.unmount();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(signal.aborted).toBe(false);

    // Once the LAST consumer unmounts (panel closed), WEB-PERF-003 still holds.
    composer.unmount();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(signal.aborted).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Stale-successor race (F2)
// ---------------------------------------------------------------------------
describe('useAssistStream — stale stream teardown', () => {
  it("an aborted stream's finally does not clear its successor's streaming state", async () => {
    const { result } = renderHook(() => useAssistStream('org-1', 'flow-1'));

    await act(async () => {
      void result.current.sendUserText('first');
    });
    expect(captured).toHaveLength(1);

    await act(async () => {
      void result.current.sendUserText('second');
    });
    expect(captured).toHaveLength(2);
    expect(storeState.streaming).not.toBeNull();

    // `@microsoft/fetch-event-source` RESOLVES (never rejects) on external
    // abort, so stream #1's `finally` runs a microtask AFTER #2 already
    // claimed `streaming`. Ungated, it unlocks the composer and hides Stop
    // while stream #2 is still running.
    await act(async () => {
      settle[0]!();
      await Promise.resolve();
    });

    expect(storeState.streaming).not.toBeNull();
  });

  it('the CURRENT stream\'s finally still clears streaming (negative control)', async () => {
    const { result } = renderHook(() => useAssistStream('org-1', 'flow-1'));

    await act(async () => {
      void result.current.sendUserText('only');
    });
    expect(storeState.streaming).not.toBeNull();

    await act(async () => {
      settle[0]!();
      await Promise.resolve();
    });

    expect(storeState.streaming).toBeNull();
  });

  it('a pending form prompt survives its own stream\'s finally', async () => {
    const { result } = renderHook(() => useAssistStream('org-1', 'flow-1'));

    await act(async () => {
      void result.current.sendUserText('need creds');
    });
    act(() => {
      captured[0]!.init.onmessage!({
        event: 'form-prompt',
        data: JSON.stringify({ messageId: 'm-1', callId: 'c-creds', form: { fields: [] } }),
      });
    });

    await act(async () => {
      settle[0]!();
      await Promise.resolve();
    });

    expect(storeState.streaming).toEqual({ messageId: 'm-1', pendingFormCallId: 'c-creds' });
  });
});

// ---------------------------------------------------------------------------
// Failed token refresh (F3)
// ---------------------------------------------------------------------------
describe('useAssistStream — failed token refresh', () => {
  it('surfaces a rejected refreshAccessToken as fatal instead of retrying forever', async () => {
    mockRefreshAccessToken.mockRejectedValue(new Error('refresh token expired'));
    const { result } = renderHook(() => useAssistStream('org-1', 'flow-1'));
    await act(async () => {
      void result.current.sendUserText('hello');
    });
    const { onopen, onerror } = captured[0]!.init;

    let thrown: unknown;
    await act(async () => {
      try {
        await onopen!(fakeResponse(401));
      } catch (e) {
        thrown = e;
      }
    });
    expect(thrown).toBeDefined();

    // The library reconnects whenever onerror returns undefined. A dead session
    // must STOP the loop — otherwise it hammers /auth/refresh_token ~1×/s with
    // the composer locked forever.
    expect(() => onerror!(thrown)).toThrow();
    expect(mockUpdateMessage).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        blocks: expect.arrayContaining([
          expect.objectContaining({ kind: 'error', code: 'auth_refresh_failed' }),
        ]),
      }),
    );
    expect(storeState.streaming).toBeNull();
  });

  it('a SUCCESSFUL refresh still yields a retriable error (negative control)', async () => {
    const { result } = renderHook(() => useAssistStream('org-1', 'flow-1'));
    await act(async () => {
      void result.current.sendUserText('hello');
    });
    const { onopen, onerror } = captured[0]!.init;

    let thrown: unknown;
    await act(async () => {
      try {
        await onopen!(fakeResponse(401));
      } catch (e) {
        thrown = e;
      }
    });
    expect((thrown as Error).message).toBe('auth refreshed, retry');
    expect(() => onerror!(thrown)).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// Per-event handling (F7 — these branches shipped with no coverage at all)
// ---------------------------------------------------------------------------
describe('useAssistStream — event handling', () => {
  async function startStream() {
    const { result } = renderHook(() => useAssistStream('org-1', 'flow-1'));
    await act(async () => {
      void result.current.sendUserText('hello');
    });
    return { result, onmessage: captured[0]!.init.onmessage! };
  }

  it('`done` resets streaming when the turn ended on ordinary content', async () => {
    const { onmessage } = await startStream();
    act(() => {
      onmessage({ event: 'text-delta', data: JSON.stringify({ messageId: 'm-1', delta: 'hi' }) });
      onmessage({ event: 'done', data: JSON.stringify({ messageId: 'm-1' }) });
    });
    expect(storeState.streaming).toBeNull();
  });

  it('`done` KEEPS the pending call when the turn ended on a form prompt', async () => {
    const { onmessage } = await startStream();
    act(() => {
      onmessage({
        event: 'form-prompt',
        data: JSON.stringify({ messageId: 'm-1', callId: 'c-creds', form: { fields: [] } }),
      });
      onmessage({ event: 'done', data: JSON.stringify({ messageId: 'm-1' }) });
    });
    expect(storeState.streaming).toEqual({ messageId: 'm-1', pendingFormCallId: 'c-creds' });
  });

  it('`done` KEEPS the pending call when the turn ended on a confirmation prompt', async () => {
    const { onmessage } = await startStream();
    act(() => {
      onmessage({
        event: 'confirmation-required',
        data: JSON.stringify({
          messageId: 'm-1',
          callId: 'c-confirm',
          toolName: 'publish_flow',
          summary: { title: 'Publish?', detail: 'v3' },
        }),
      });
      onmessage({ event: 'done', data: JSON.stringify({ messageId: 'm-1' }) });
    });
    expect(storeState.streaming).toEqual({ messageId: 'm-1', pendingFormCallId: 'c-confirm' });
  });

  it('`usage` patches token counts onto the inflight message and adds the cost', async () => {
    const { onmessage } = await startStream();
    act(() => {
      onmessage({ event: 'text-delta', data: JSON.stringify({ messageId: 'm-1', delta: 'hi' }) });
      onmessage({
        event: 'usage',
        data: JSON.stringify({
          messageId: 'm-1',
          inputTokens: 120,
          outputTokens: 34,
          cacheCreationTokens: 0,
          cacheReadTokens: 800,
          costUsd: '0.0125',
          modelId: 'claude-opus-5',
        }),
      });
    });
    expect(mockUpdateMessage).toHaveBeenCalledWith('m-1', {
      inputTokens: 120,
      outputTokens: 34,
      costUsd: '0.0125',
      modelId: 'claude-opus-5',
    });
    expect(mockAddCost).toHaveBeenCalledWith(0.0125);
  });

  it('`usage` with an unparseable costUsd patches tokens but adds no cost', async () => {
    const { onmessage } = await startStream();
    act(() => {
      onmessage({ event: 'text-delta', data: JSON.stringify({ messageId: 'm-1', delta: 'hi' }) });
      onmessage({
        event: 'usage',
        data: JSON.stringify({
          messageId: 'm-1',
          inputTokens: 1,
          outputTokens: 1,
          cacheCreationTokens: 0,
          cacheReadTokens: 0,
          costUsd: 'not-a-number',
          modelId: 'claude-opus-5',
        }),
      });
    });
    expect(mockAddCost).not.toHaveBeenCalled();
  });

  it('`usage` before any message allocation is a no-op (no phantom message)', async () => {
    const { onmessage } = await startStream();
    act(() => {
      onmessage({
        event: 'usage',
        data: JSON.stringify({
          messageId: 'm-1',
          inputTokens: 5,
          outputTokens: 5,
          cacheCreationTokens: 0,
          cacheReadTokens: 0,
          costUsd: '0.01',
          modelId: 'claude-opus-5',
        }),
      });
    });
    // Only the echoed USER message exists — no assistant message was allocated.
    expect(mockAppendMessage).toHaveBeenCalledTimes(1);
    expect(mockUpdateMessage).not.toHaveBeenCalled();
    expect(mockAddCost).not.toHaveBeenCalled();
  });

  it('an `error` event before any text-delta still allocates a message and renders', async () => {
    const { onmessage } = await startStream();
    act(() => {
      onmessage({
        event: 'error',
        data: JSON.stringify({ messageId: '', code: 'budget_exceeded', message: 'cap hit' }),
      });
    });
    // calls[0] is the echoed USER message from sendUserText; the assistant
    // message is the lazily-allocated one under test.
    expect(mockAppendMessage).toHaveBeenCalledTimes(2);
    const allocatedId = (mockAppendMessage.mock.calls[1]![0] as { id: string }).id;
    expect(mockUpdateMessage).toHaveBeenCalledWith(allocatedId, {
      blocks: [{ kind: 'error', code: 'budget_exceeded', message: 'cap hit' }],
    });
  });

  it('a `trigger-secret` event renders the plaintext block verbatim', async () => {
    const { onmessage } = await startStream();
    act(() => {
      onmessage({
        event: 'trigger-secret',
        data: JSON.stringify({
          messageId: 'm-1',
          vertexId: 'v-9',
          componentId: 'github_webhook_trigger',
          signingSecret: 'whsec_live_value',
        }),
      });
    });
    expect(mockUpdateMessage).toHaveBeenCalledWith('m-1', {
      blocks: [
        {
          kind: 'trigger-secret',
          vertexId: 'v-9',
          componentId: 'github_webhook_trigger',
          signingSecret: 'whsec_live_value',
        },
      ],
    });
  });

  // The shared-dto stream union carries `warning`; the handler was missing, so
  // every advisory svc emitted was dropped on the floor.
  it('a `warning` event renders a warning block without ending the turn', async () => {
    const { onmessage } = await startStream();
    act(() => {
      onmessage({ event: 'text-delta', data: JSON.stringify({ messageId: 'm-1', delta: 'working' }) });
      onmessage({
        event: 'warning',
        data: JSON.stringify({
          messageId: 'm-1',
          code: 'partial_catalog',
          message: 'Some connectors were unavailable.',
        }),
      });
    });
    expect(mockUpdateMessage).toHaveBeenLastCalledWith('m-1', {
      blocks: [
        { kind: 'text', text: 'working' },
        { kind: 'warning', code: 'partial_catalog', message: 'Some connectors were unavailable.' },
      ],
    });
    // Non-fatal: the turn is still in flight.
    expect(storeState.streaming).not.toBeNull();
  });

  it('a `warning` before any text-delta lazily allocates a message', async () => {
    const { onmessage } = await startStream();
    act(() => {
      onmessage({
        event: 'warning',
        data: JSON.stringify({ messageId: 'm-1', code: 'slow_provider', message: 'Provider is slow.' }),
      });
    });
    // calls[0] is the echoed USER message from sendUserText.
    expect(mockAppendMessage).toHaveBeenCalledTimes(2);
    expect((mockAppendMessage.mock.calls[1]![0] as { id: string }).id).toBe('m-1');
    expect(mockUpdateMessage).toHaveBeenCalledWith('m-1', {
      blocks: [{ kind: 'warning', code: 'slow_provider', message: 'Provider is slow.' }],
    });
  });

  it('onopen treats a 200 with a non-event-stream content type as FATAL (proxy misconfig)', async () => {
    const { result } = renderHook(() => useAssistStream('org-1', 'flow-1'));
    await act(async () => {
      void result.current.sendUserText('hello');
    });
    const { onopen, onerror } = captured[0]!.init;

    let thrown: unknown;
    await act(async () => {
      try {
        await onopen!(fakeResponse(200, 'text/html'));
      } catch (e) {
        thrown = e;
      }
    });
    expect((thrown as Error).message).toContain('SSE wrong content-type: text/html');
    // Fatal means STOP: the library must not reconnect into the SPA shell.
    expect(() => onerror!(thrown)).toThrow();
    expect(storeState.streaming).toBeNull();
  });
});
