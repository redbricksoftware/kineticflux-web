import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

// ---------------------------------------------------------------------------
// fetchEventSource mock — captures the init so the test can drive onmessage.
// ---------------------------------------------------------------------------
interface CapturedInit {
  headers?: Record<string, string>;
  fetch?: typeof fetch;
  signal?: AbortSignal;
  onmessage?: (ev: { event: string; data: string; id?: string }) => void;
}
const captured: { url: string; init: CapturedInit }[] = [];

vi.mock('@microsoft/fetch-event-source', () => ({
  fetchEventSource: vi.fn((url: string, init: CapturedInit) => {
    captured.push({ url, init });
    return new Promise(() => {});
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

beforeEach(() => {
  captured.length = 0;
  mockAccessToken = 'tok';
  mockRefreshAccessToken.mockClear();
  resetStore();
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
    const { result } = renderHook(() => useOrgAssistStream('org-1'));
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

  it('does NOT set pendingBuild for an unrelated tool-result', async () => {
    const { result } = renderHook(() => useOrgAssistStream('org-1'));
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
    const { result } = renderHook(() => useOrgAssistStream('org-1'));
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
    const { result, unmount } = renderHook(() => useOrgAssistStream('org-1'));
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
    const { result } = renderHook(() => useOrgAssistStream('org-1'));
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
