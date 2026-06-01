import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ConversationThread } from '../conversation-thread';
import { useAssistantStore } from '../../../stores/assistantStore';
import { AssistMessageRoleENUM, AssistToolNameENUM } from '../../../api/assist/types';
import type { AssistMessageBlock } from '../../../api/assist/types';

vi.mock('../hooks/useAssistConversation', () => ({
  useAssistConversation: vi.fn(),
}));
vi.mock('../blocks/TextBlock', () => ({ TextBlock: () => <div data-testid="text-block" /> }));
vi.mock('../blocks/ErrorBlock', () => ({ ErrorBlock: () => <div data-testid="error-block" /> }));
vi.mock('../blocks/FormPromptBlock', () => ({ FormPromptBlock: () => null }));
vi.mock('../blocks/FormSubmissionBlock', () => ({ FormSubmissionBlock: () => null }));

function makeMessage(id: string, blocks: AssistMessageBlock[] = [{ kind: 'text', text: 'hi' }]) {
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

function mockScrollable(el: HTMLElement) {
  Object.defineProperty(el, 'scrollHeight', { value: 1000, configurable: true });
  Object.defineProperty(el, 'clientHeight', { value: 400, configurable: true });
  let _scrollTop = 600;
  Object.defineProperty(el, 'scrollTop', {
    get: () => _scrollTop,
    set: (v: number) => {
      _scrollTop = v;
    },
    configurable: true,
  });
  return { getScrollTop: () => _scrollTop, setScrollTop: (v: number) => { _scrollTop = v; } };
}

function renderThread() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={qc}>
        <ConversationThread orgId="org-1" flowId="flow-1" />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

function resetStore() {
  useAssistantStore.setState({
    conversationId: 'c-1',
    messages: [],
    streaming: null,
    layoutMode: 'panel',
    totalCostUsd: 0,
  });
}

describe('ConversationThread scroll-to-bottom', () => {
  beforeEach(resetStore);

  it('containerRef is attached and renders without throwing', () => {
    const { container } = renderThread();
    expect(container.firstChild).not.toBeNull();
  });

  it('scrolls to bottom when a new message is appended while pinned', () => {
    const { container } = renderThread();
    const el = container.firstElementChild as HTMLElement;
    const { getScrollTop } = mockScrollable(el);
    act(() => {
      useAssistantStore.setState({ messages: [makeMessage('m-1')] });
    });
    expect(getScrollTop()).toBe(1000);
  });

  it('does not scroll when user has scrolled up away from bottom', () => {
    const { container } = renderThread();
    const el = container.firstElementChild as HTMLElement;
    const { getScrollTop, setScrollTop } = mockScrollable(el);
    setScrollTop(0);
    act(() => {
      el.dispatchEvent(new Event('scroll', { bubbles: true }));
    });
    const before = getScrollTop();
    act(() => {
      useAssistantStore.setState({ messages: [makeMessage('m-1'), makeMessage('m-2')] });
    });
    expect(getScrollTop()).toBe(before);
  });
});

describe('ConversationThread tool grouping', () => {
  beforeEach(resetStore);

  it('renders consecutive tool-call/tool-result pairs as one collapsed group', () => {
    const blocks: AssistMessageBlock[] = [
      { kind: 'tool-call', callId: 'c1', toolName: AssistToolNameENUM.SEARCH_COMPONENTS, args: {} },
      { kind: 'tool-result', callId: 'c1', result: {} },
      { kind: 'tool-call', callId: 'c2', toolName: AssistToolNameENUM.ADD_NODE, args: {} },
      { kind: 'tool-result', callId: 'c2', result: {} },
      { kind: 'tool-call', callId: 'c3', toolName: AssistToolNameENUM.ADD_EDGE, args: {} },
      { kind: 'tool-result', callId: 'c3', result: {} },
    ];
    useAssistantStore.setState({ messages: [makeMessage('m-1', blocks)] });
    const { container } = renderThread();
    const groups = container.querySelectorAll('[data-testid="assist-tool-group"]');
    expect(groups.length).toBe(1);
    expect(groups[0]!.textContent).toContain('3 tool calls');
    const pairs = groups[0]!.querySelectorAll('[data-testid="assist-tool-pair"]');
    expect(pairs.length).toBe(3);
  });

  it('uses singular "tool call" label for a single pair', () => {
    const blocks: AssistMessageBlock[] = [
      { kind: 'tool-call', callId: 'c1', toolName: AssistToolNameENUM.SEARCH_COMPONENTS, args: {} },
      { kind: 'tool-result', callId: 'c1', result: {} },
    ];
    useAssistantStore.setState({ messages: [makeMessage('m-1', blocks)] });
    const { container } = renderThread();
    const summary = container.querySelector('[data-testid="assist-tool-group"] summary');
    expect(summary?.textContent).toBe('1 tool call');
  });

  it('splits into separate groups when a text block appears between tool loops', () => {
    const blocks: AssistMessageBlock[] = [
      { kind: 'tool-call', callId: 'c1', toolName: AssistToolNameENUM.SEARCH_COMPONENTS, args: {} },
      { kind: 'tool-result', callId: 'c1', result: {} },
      { kind: 'text', text: 'partial thought' },
      { kind: 'tool-call', callId: 'c2', toolName: AssistToolNameENUM.ADD_NODE, args: {} },
      { kind: 'tool-result', callId: 'c2', result: {} },
      { kind: 'tool-call', callId: 'c3', toolName: AssistToolNameENUM.ADD_EDGE, args: {} },
      { kind: 'tool-result', callId: 'c3', result: {} },
    ];
    useAssistantStore.setState({ messages: [makeMessage('m-1', blocks)] });
    const { container } = renderThread();
    const groups = container.querySelectorAll('[data-testid="assist-tool-group"]');
    expect(groups.length).toBe(2);
    expect(groups[0]!.textContent).toContain('1 tool call');
    expect(groups[1]!.textContent).toContain('2 tool calls');
  });

  it('shows pending pulse for an unresolved tool-call (no matching result yet)', () => {
    const blocks: AssistMessageBlock[] = [
      { kind: 'tool-call', callId: 'c1', toolName: AssistToolNameENUM.SEARCH_COMPONENTS, args: {} },
    ];
    useAssistantStore.setState({ messages: [makeMessage('m-1', blocks)] });
    const { container } = renderThread();
    const groups = container.querySelectorAll('[data-testid="assist-tool-group"]');
    expect(groups.length).toBe(1);
    // No Check icon (no result yet) — animate-ping pulse is rendered instead.
    expect(groups[0]!.querySelector('.animate-ping')).not.toBeNull();
  });
});

describe('ConversationThread thinking indicator', () => {
  beforeEach(resetStore);

  it('renders when streaming is non-null and no form is pending', () => {
    useAssistantStore.setState({ streaming: { messageId: 'm-1', pendingFormCallId: null } });
    const { queryByTestId } = renderThread();
    expect(queryByTestId('assist-thinking')).not.toBeNull();
  });

  it('hides when streaming is null', () => {
    useAssistantStore.setState({ streaming: null });
    const { queryByTestId } = renderThread();
    expect(queryByTestId('assist-thinking')).toBeNull();
  });

  it('hides when a form is pending (user is the one expected to act)', () => {
    useAssistantStore.setState({ streaming: { messageId: 'm-1', pendingFormCallId: 'c-9' } });
    const { queryByTestId } = renderThread();
    expect(queryByTestId('assist-thinking')).toBeNull();
  });
});
