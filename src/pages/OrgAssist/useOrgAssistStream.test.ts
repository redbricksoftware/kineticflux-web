import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

// ---------------------------------------------------------------------------
// fetchEventSource mock — captures the init so the test can drive onmessage.
// ---------------------------------------------------------------------------
interface CapturedInit {
  headers?: Record<string, string>;
  onmessage?: (ev: { event: string; data: string; id?: string }) => void;
}
const captured: { url: string; init: CapturedInit }[] = [];

vi.mock('@microsoft/fetch-event-source', () => ({
  fetchEventSource: vi.fn((url: string, init: CapturedInit) => {
    captured.push({ url, init });
    return new Promise(() => {});
  }),
}));

vi.mock('@/auth/authStore', () => ({
  useAuthStore: {
    getState: () => ({ accessToken: 'tok', refreshAccessToken: vi.fn() }),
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
