import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { InfiniteData } from '@tanstack/react-query';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import type { ListOrgAssistConversationsResponse } from '@/api/assist/types';

// ---------------------------------------------------------------------------
// fetchEventSource mock — captures the init so the test can drive onmessage.
// ---------------------------------------------------------------------------
interface CapturedInit {
  headers?: Record<string, string>;
  body?: string;
  fetch?: typeof fetch;
  signal?: AbortSignal;
  onmessage?: (ev: { event: string; data: string; id?: string }) => void;
  onopen?: (res: { ok: boolean; status: number; headers: { get: (k: string) => string | null } }) => Promise<void>;
  onerror?: (err: unknown) => void;
}
// `resolve` lets a test settle the stream promise on demand (needed to observe
// the `finally`-block cleanup, e.g. the post-stream conversations-list
// invalidation) without affecting tests that never call it — the promise just
// stays pending, as before.
const captured: { url: string; init: CapturedInit; resolve: () => void }[] = [];

vi.mock('@microsoft/fetch-event-source', () => ({
  fetchEventSource: vi.fn((url: string, init: CapturedInit) => {
    return new Promise<void>((resolve) => {
      captured.push({ url, init, resolve });
    });
  }),
}));

// Mutable so tests can simulate a refresh rotating the token (WEB-BUG-007:
// the fix reads this LIVE via a custom fetch, not a one-time header snapshot).
let mockAccessToken = 'tok';
const mockRefreshAccessToken = vi.fn();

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

vi.mock('@/api/orgAssist', () => ({
  orgMessagesUrl: (orgId: string) => `/organizations/${orgId}/assist/messages`,
}));

vi.mock('@/lib/reportError', () => ({ reportError: vi.fn() }));

import { useOrgAssistStream } from './useOrgAssistStream';
import { useOrgAssistStore } from '@/stores/orgAssistStore';
import { AssistToolNameENUM } from '@/api/assist/types';

function resetStore() {
  useOrgAssistStore.setState({
    conversationId: null,
    messages: [],
    streaming: null,
    totalCostUsd: 0,
    composerDraft: '',
    pendingBuild: null,
  });
}

let qc: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return createElement(QueryClientProvider, { client: qc }, children);
}

beforeEach(() => {
  captured.length = 0;
  mockAccessToken = 'tok';
  mockRefreshAccessToken.mockClear();
  resetStore();
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

// Drive a full start_flow_build turn through the captured onmessage handler.
function emitStartFlowBuildTurn(onmessage: NonNullable<CapturedInit['onmessage']>) {
  onmessage({
    event: 'tool-call',
    data: JSON.stringify({
      messageId: 'm1',
      callId: 'call-1',
      toolName: AssistToolNameENUM.START_FLOW_BUILD,
      args: { name: 'My Flow', seedPrompt: 'build it' },
    }),
  });
  onmessage({
    event: 'tool-result',
    data: JSON.stringify({
      messageId: 'm1',
      callId: 'call-1',
      result: { flowId: 'flow-xyz', name: 'My Flow', seedPrompt: 'build it' },
    }),
  });
  onmessage({ event: 'done', data: JSON.stringify({ messageId: 'm1' }) });
}

describe('useOrgAssistStream — start_flow_build auto-build handoff', () => {
  it('sets pendingBuild from the start_flow_build tool-result', async () => {
    const { result } = renderHook(() => useOrgAssistStream('org-1'), { wrapper });
    await act(async () => {
      void result.current.sendUserText('build me a flow');
    });
    const onmessage = captured[0]?.init.onmessage;
    expect(onmessage).toBeTypeOf('function');
    act(() => emitStartFlowBuildTurn(onmessage!));

    expect(useOrgAssistStore.getState().pendingBuild).toEqual({
      flowId: 'flow-xyz',
      name: 'My Flow',
      seedPrompt: 'build it',
    });
  });

  it('nothing of a turn reaches the conversation that was opened meanwhile (web-051-03)', async () => {
    const { result } = renderHook(() => useOrgAssistStream('org-1'), { wrapper });
    await act(async () => {
      void result.current.sendUserText('build me a flow');
    });
    const { init } = captured[0]!;
    act(() => {
      result.current.leave();
      useOrgAssistStore.getState().resetConversation();
    });
    expect(init.signal?.aborted).toBe(true);
    act(() => emitStartFlowBuildTurn(init.onmessage!));
    expect(useOrgAssistStore.getState()).toMatchObject({ messages: [], streaming: null, pendingBuild: null });
  });

  it('does NOT set pendingBuild for an unrelated tool-result', async () => {
    const { result } = renderHook(() => useOrgAssistStream('org-1'), { wrapper });
    await act(async () => {
      void result.current.sendUserText('list my flows');
    });
    const onmessage = captured[0]!.init.onmessage!;
    act(() => {
      onmessage({
        event: 'tool-call',
        data: JSON.stringify({ messageId: 'm1', callId: 'c9', toolName: AssistToolNameENUM.LIST_FLOWS, args: {} }),
      });
      onmessage({
        event: 'tool-result',
        data: JSON.stringify({ messageId: 'm1', callId: 'c9', result: { flows: [], nextCursor: null } }),
      });
      onmessage({ event: 'done', data: JSON.stringify({ messageId: 'm1' }) });
    });
    expect(useOrgAssistStore.getState().pendingBuild).toBeNull();
  });
});

describe('useOrgAssistStream — SSE hardening (WEB-BUG-007, WEB-PERF-011, WEB-QUAL-005)', () => {
  // WEB-BUG-007: identical defect to useAssistStream — fetch-event-source
  // snapshots headers once and reuses it on every reconnect. A custom fetch
  // re-reads the live token per request so a 401->refresh->retry cycle
  // carries the freshly-refreshed Bearer instead of looping with the stale
  // one forever.
  it('passes a custom fetch that re-reads the live access token on every call', async () => {
    const { result } = renderHook(() => useOrgAssistStream('org-1'), { wrapper });
    await act(async () => {
      void result.current.sendUserText('hello');
    });
    const { fetch: authedFetch } = captured[0]!.init;
    expect(authedFetch).toBeTypeOf('function');

    const realFetch = vi.fn().mockResolvedValue(new Response(null));
    vi.stubGlobal('fetch', realFetch);
    try {
      await authedFetch!('http://x/events', { headers: {} });
      expect(new Headers(realFetch.mock.calls[0]![1].headers).get('Authorization')).toBe('Bearer tok');

      mockAccessToken = 'refreshed-token';
      await authedFetch!('http://x/events', { headers: {} });
      expect(new Headers(realFetch.mock.calls[1]![1].headers).get('Authorization')).toBe(
        'Bearer refreshed-token',
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  // WEB-PERF-011: navigating away mid-turn used to unmount without aborting —
  // the SSE stream (openWhenHidden:true) kept running server-side.
  it('aborts the in-flight SSE signal on unmount', async () => {
    const { result, unmount } = renderHook(() => useOrgAssistStream('org-1'), { wrapper });
    await act(async () => {
      void result.current.sendUserText('hello');
    });
    const signal = captured[0]?.init.signal;
    expect(signal).toBeDefined();
    expect(signal!.aborted).toBe(false);

    unmount();

    expect(signal!.aborted).toBe(true);
  });

  // WEB-QUAL-005: the shared ToolGroup's toolResultFailed() gates purely on
  // resultBlock?.isError===true; dropping the flag made failed org-level
  // tool calls render as if they'd succeeded.
  it('includes isError on the tool-result block, matching useAssistStream', async () => {
    const { result } = renderHook(() => useOrgAssistStream('org-1'), { wrapper });
    await act(async () => {
      void result.current.sendUserText('do something that fails');
    });
    const onmessage = captured[0]!.init.onmessage!;
    act(() => {
      onmessage({
        event: 'tool-call',
        data: JSON.stringify({ messageId: 'm1', callId: 'c-fail', toolName: AssistToolNameENUM.LIST_FLOWS, args: {} }),
      });
      onmessage({
        event: 'tool-result',
        data: JSON.stringify({ messageId: 'm1', callId: 'c-fail', result: { message: 'boom' }, isError: true }),
      });
    });

    const assistantMsg = useOrgAssistStore.getState().messages.find((m) => m.id === 'm1');
    const resultBlock = assistantMsg?.blocks.find(
      (b): b is Extract<typeof b, { kind: 'tool-result' }> => b.kind === 'tool-result',
    );
    expect(resultBlock?.isError).toBe(true);
  });
});

describe('useOrgAssistStream — conversation history wiring (Task 7)', () => {
  const conversationsKey = ['org-assist-conversations', 'org-1'];

  function seedConversationsList(): void {
    const data: InfiniteData<ListOrgAssistConversationsResponse> = {
      pages: [
        {
          items: [
            { id: 'c9', title: 'Old title', updatedAt: '2026-01-01T00:00:00.000Z' },
            { id: 'c-other', title: 'Untouched', updatedAt: '2026-01-01T00:00:00.000Z' },
          ],
          nextCursor: null,
        },
      ],
      pageParams: [undefined],
    };
    qc.setQueryData(conversationsKey, data);
  }

  it('includes the store conversationId in the outgoing POST body when set', async () => {
    useOrgAssistStore.getState().setConversationId('c1');
    const { result } = renderHook(() => useOrgAssistStream('org-1'), { wrapper });
    await act(async () => {
      void result.current.sendUserText('hello');
    });
    const body = JSON.parse(captured[0]!.init.body!) as { conversationId?: string };
    expect(body.conversationId).toBe('c1');
  });

  it('omits conversationId from the outgoing POST body when the store has none', async () => {
    const { result } = renderHook(() => useOrgAssistStream('org-1'), { wrapper });
    await act(async () => {
      void result.current.sendUserText('hello');
    });
    const body = JSON.parse(captured[0]!.init.body!) as { conversationId?: string };
    expect('conversationId' in body).toBe(false);
  });

  it('claims the conversationId from a conversation-meta frame and invalidates the conversations list', async () => {
    seedConversationsList();
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');
    const { result } = renderHook(() => useOrgAssistStream('org-1'), { wrapper });
    await act(async () => {
      void result.current.sendUserText('hello');
    });
    const onmessage = captured[0]!.init.onmessage!;
    act(() => {
      onmessage({
        event: 'conversation-meta',
        data: JSON.stringify({ messageId: 'm1', conversationId: 'c9' }),
      });
    });

    expect(useOrgAssistStore.getState().conversationId).toBe('c9');
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: conversationsKey });
  });

  it('patches the matching item title across infinite pages on a conversation-title frame', async () => {
    seedConversationsList();
    const { result } = renderHook(() => useOrgAssistStream('org-1'), { wrapper });
    await act(async () => {
      void result.current.sendUserText('hello');
    });
    const onmessage = captured[0]!.init.onmessage!;
    act(() => {
      onmessage({
        event: 'conversation-title',
        data: JSON.stringify({ messageId: 'm1', conversationId: 'c9', title: 'New title' }),
      });
    });

    const data = qc.getQueryData<InfiniteData<ListOrgAssistConversationsResponse>>(conversationsKey);
    expect(data?.pages[0]?.items.find((it) => it.id === 'c9')?.title).toBe('New title');
    // Unrelated rows are untouched.
    expect(data?.pages[0]?.items.find((it) => it.id === 'c-other')?.title).toBe('Untouched');
  });

  it('invalidates the conversations list once the stream completes (post-done cleanup)', async () => {
    seedConversationsList();
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');
    const { result } = renderHook(() => useOrgAssistStream('org-1'), { wrapper });
    let sendPromise!: Promise<void>;
    await act(async () => {
      sendPromise = result.current.sendUserText('hello');
    });
    const onmessage = captured[0]!.init.onmessage!;
    act(() => {
      onmessage({ event: 'done', data: JSON.stringify({ messageId: 'm1' }) });
    });

    // Settle the mocked fetchEventSource promise so `consume`'s `finally` runs.
    captured[0]!.resolve();
    await act(async () => {
      await sendPromise;
    });

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: conversationsKey });
  });
});

// ---------------------------------------------------------------------------
// Same defect class as useAssistStream's F2/F3 — verified present here by
// direct code read, so fixed in both hooks.
// ---------------------------------------------------------------------------
describe('useOrgAssistStream — stale stream teardown', () => {
  it("an aborted stream's finally does not clear its successor's streaming state", async () => {
    const { result } = renderHook(() => useOrgAssistStream('org-1'), { wrapper });
    await act(async () => {
      void result.current.sendUserText('first');
    });
    await act(async () => {
      void result.current.sendUserText('second');
    });
    expect(captured).toHaveLength(2);
    expect(useOrgAssistStore.getState().streaming).not.toBeNull();

    // `@microsoft/fetch-event-source` RESOLVES on external abort, so stream #1's
    // `finally` lands a microtask AFTER #2 claimed `streaming` — clearing it
    // unlocks the composer and hides Stop while #2 is still running.
    await act(async () => {
      captured[0]!.resolve();
      await Promise.resolve();
    });

    expect(useOrgAssistStore.getState().streaming).not.toBeNull();
  });

  it("the current stream's finally still clears streaming (negative control)", async () => {
    const { result } = renderHook(() => useOrgAssistStream('org-1'), { wrapper });
    await act(async () => {
      void result.current.sendUserText('only');
    });
    expect(useOrgAssistStore.getState().streaming).not.toBeNull();

    await act(async () => {
      captured[0]!.resolve();
      await Promise.resolve();
    });

    expect(useOrgAssistStore.getState().streaming).toBeNull();
  });
});

describe('useOrgAssistStream — failed token refresh', () => {
  function fakeResponse(status: number, contentType = 'text/event-stream') {
    return {
      ok: status >= 200 && status < 300,
      status,
      headers: { get: (k: string) => (k === 'content-type' ? contentType : null) },
    };
  }

  it('surfaces a rejected refreshAccessToken as fatal instead of retrying forever', async () => {
    mockRefreshAccessToken.mockRejectedValueOnce(new Error('refresh token expired'));
    const { result } = renderHook(() => useOrgAssistStream('org-1'), { wrapper });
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

    // onerror returning undefined means "reconnect" — a dead session must stop
    // the loop instead of hammering /auth/refresh_token with the composer locked.
    expect(() => onerror!(thrown)).toThrow();
    const blocks = useOrgAssistStore.getState().messages.at(-1)?.blocks ?? [];
    expect(blocks).toContainEqual(
      expect.objectContaining({ kind: 'error', code: 'auth_refresh_failed' }),
    );
    expect(useOrgAssistStore.getState().streaming).toBeNull();
  });

  it('a SUCCESSFUL refresh still yields a retriable error (negative control)', async () => {
    const { result } = renderHook(() => useOrgAssistStream('org-1'), { wrapper });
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

describe('useOrgAssistStream — usage cache tokens (1-2)', () => {
  it('persists cacheCreationTokens/cacheReadTokens from a usage frame, not just input/output', async () => {
    const { result } = renderHook(() => useOrgAssistStream('org-1'), { wrapper });
    await act(async () => {
      void result.current.sendUserText('hello');
    });
    const onmessage = captured[0]!.init.onmessage!;
    act(() => {
      // A text-delta first so `inflight` is allocated (usage is a no-op otherwise).
      onmessage({ event: 'text-delta', data: JSON.stringify({ messageId: 'm1', delta: 'hi' }) });
      onmessage({
        event: 'usage',
        data: JSON.stringify({
          messageId: 'm1',
          inputTokens: 120,
          outputTokens: 34,
          cacheCreationTokens: 12,
          cacheReadTokens: 800,
          costUsd: '0.0125',
          modelId: 'claude-opus-5',
        }),
      });
    });

    const msg = useOrgAssistStore.getState().messages.find((m) => m.id === 'm1');
    expect(msg?.cacheCreationTokens).toBe(12);
    expect(msg?.cacheReadTokens).toBe(800);
    // input/output still land (regression guard).
    expect(msg?.inputTokens).toBe(120);
    expect(msg?.outputTokens).toBe(34);
  });
});

describe('useOrgAssistStream — warning frames', () => {
  it('renders a `warning` frame as a warning block without ending the turn', async () => {
    const { result } = renderHook(() => useOrgAssistStream('org-1'), { wrapper });
    await act(async () => {
      void result.current.sendUserText('hello');
    });
    const onmessage = captured[0]!.init.onmessage!;
    act(() => {
      onmessage({ event: 'text-delta', data: JSON.stringify({ messageId: 'm1', delta: 'working' }) });
      onmessage({
        event: 'warning',
        data: JSON.stringify({
          messageId: 'm1',
          code: 'partial_catalog',
          message: 'Some connectors were unavailable.',
        }),
      });
    });

    const blocks = useOrgAssistStore.getState().messages.at(-1)?.blocks ?? [];
    expect(blocks).toContainEqual({
      kind: 'warning',
      code: 'partial_catalog',
      message: 'Some connectors were unavailable.',
    });
    // Non-fatal: the turn is still in flight.
    expect(useOrgAssistStore.getState().streaming).not.toBeNull();
  });
});
