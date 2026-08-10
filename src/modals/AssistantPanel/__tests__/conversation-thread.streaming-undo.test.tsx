/**
 * Coverage for two ConversationThread behaviours the other suites don't reach:
 *
 *  1. The streaming→settled effect, which invalidates BOTH the assist-undo
 *     query (so the button appears/disappears) and the flow query (so the
 *     canvas picks up a graph the turn mutated server-side).
 *  2. Undo attachment: the handle goes on the LAST tool-group of the message
 *     whose id matches `undo.messageId`, and on nothing else.
 *
 * conversation-thread.test.tsx pins useAssistUndo to `available: false`, so
 * neither path is exercised there.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ConversationThread } from '../conversation-thread';
import { useAssistantStore } from '../../../stores/assistantStore';
import { AssistMessageRoleENUM, AssistToolNameENUM } from '../../../api/assist/types';
import type { PanelBlock } from '../../../api/assist/types';

const undoHandle = {
  available: false,
  messageId: undefined as string | undefined,
  preGraph: undefined,
  currentGraph: undefined,
  performUndo: vi.fn().mockResolvedValue(undefined),
  isUndoing: false,
};
vi.mock('../hooks/useAssistUndo', () => ({
  useAssistUndo: vi.fn(() => undoHandle),
}));

function makeMessage(id: string, blocks: PanelBlock[]) {
  return {
    id,
    conversationId: 'c-1',
    organizationId: 'org-1',
    role: AssistMessageRoleENUM.ASSISTANT,
    blocks,
    inputTokens: null,
    outputTokens: null,
    cacheCreationTokens: null,
    cacheReadTokens: null,
    costUsd: null,
    modelId: null,
    createdAt: '2026-05-04T00:00:00.000Z',
  };
}

/** Two tool-groups split by a text block, so "last group" is a real choice. */
function twoGroupBlocks(): PanelBlock[] {
  return [
    { kind: 'tool-call', callId: 'a1', toolName: AssistToolNameENUM.SEARCH_COMPONENTS, args: {} },
    { kind: 'tool-result', callId: 'a1', result: {} },
    { kind: 'text', text: 'Now wiring it up.' },
    { kind: 'tool-call', callId: 'b1', toolName: AssistToolNameENUM.ADD_NODE, args: {} },
    { kind: 'tool-result', callId: 'b1', result: {} },
  ];
}

function renderThread() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');
  const utils = render(
    <MemoryRouter>
      <QueryClientProvider client={qc}>
        <ConversationThread orgId="org-1" flowId="flow-1" />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  return { ...utils, invalidateSpy };
}

beforeEach(() => {
  undoHandle.available = false;
  undoHandle.messageId = undefined;
  useAssistantStore.setState({
    conversationId: 'c-1',
    messages: [],
    streaming: null,
    layoutMode: 'panel',
    totalCostUsd: 0,
  });
});

describe('ConversationThread — streaming→settled invalidation', () => {
  it('invalidates the undo AND flow queries when a streaming turn completes', () => {
    const { invalidateSpy } = renderThread();

    act(() => {
      useAssistantStore.setState({ streaming: { messageId: 'm-1', pendingFormCallId: null } });
    });
    invalidateSpy.mockClear();

    act(() => {
      useAssistantStore.setState({ streaming: null });
    });

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['assist-undo', 'org-1', 'flow-1'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['flow', 'org-1', 'flow-1'] });
  });

  it('does not invalidate on mount or while a turn is still streaming', () => {
    const { invalidateSpy } = renderThread();
    expect(invalidateSpy).not.toHaveBeenCalled();

    act(() => {
      useAssistantStore.setState({ streaming: { messageId: 'm-1', pendingFormCallId: null } });
    });
    expect(invalidateSpy).not.toHaveBeenCalled();
  });
});

describe('ConversationThread — undo handle placement', () => {
  it('attaches undo to the LAST tool-group only', () => {
    undoHandle.available = true;
    undoHandle.messageId = 'm-1';
    useAssistantStore.setState({ messages: [makeMessage('m-1', twoGroupBlocks())] });

    const { container } = renderThread();
    const groups = container.querySelectorAll('[data-testid="assist-tool-group"]');
    expect(groups.length).toBe(2);

    expect(container.querySelectorAll('[data-testid="assist-undo-button"]').length).toBe(1);
    expect(groups[0]!.querySelector('[data-testid="assist-undo-button"]')).toBeNull();
    expect(groups[1]!.querySelector('[data-testid="assist-undo-button"]')).not.toBeNull();
  });

  it('attaches undo to no group when undo.messageId names a different message', () => {
    undoHandle.available = true;
    undoHandle.messageId = 'm-2';
    useAssistantStore.setState({
      messages: [makeMessage('m-1', twoGroupBlocks()), makeMessage('m-2', [])],
    });

    const { container } = renderThread();
    // m-2 has no tool-groups at all, so the handle has nowhere to land.
    expect(container.querySelectorAll('[data-testid="assist-tool-group"]').length).toBe(2);
    expect(container.querySelector('[data-testid="assist-undo-button"]')).toBeNull();
  });
});
