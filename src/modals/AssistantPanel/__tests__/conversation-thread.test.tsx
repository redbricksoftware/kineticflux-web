import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { ConversationThread } from '../conversation-thread';
import { useAssistantStore } from '../../../stores/assistantStore';
import { AssistMessageRoleENUM } from '../../../api/assist/types';

// Mock all child blocks — they are not under test here.
vi.mock('../hooks/useAssistConversation', () => ({
  useAssistConversation: vi.fn(),
}));
vi.mock('../blocks/TextBlock', () => ({ TextBlock: () => null }));
vi.mock('../blocks/ToolCallBlock', () => ({ ToolCallBlock: () => null }));
vi.mock('../blocks/ToolResultBlock', () => ({ ToolResultBlock: () => null }));
vi.mock('../blocks/ErrorBlock', () => ({ ErrorBlock: () => null }));
vi.mock('../blocks/FormPromptBlock', () => ({ FormPromptBlock: () => null }));
vi.mock('../blocks/FormSubmissionBlock', () => ({ FormSubmissionBlock: () => null }));

function makeMessage(id: string) {
  return {
    id,
    conversationId: 'c-1',
    organizationId: 'org-1',
    role: AssistMessageRoleENUM.ASSISTANT,
    blocks: [{ kind: 'text' as const, text: 'hi' }],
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
  // scrollTop is read/write; start at bottom so default pinnedToBottom=true is consistent.
  let _scrollTop = 600;
  Object.defineProperty(el, 'scrollTop', {
    get: () => _scrollTop,
    set: (v: number) => { _scrollTop = v; },
    configurable: true,
  });
  return { getScrollTop: () => _scrollTop, setScrollTop: (v: number) => { _scrollTop = v; } };
}

describe('ConversationThread scroll-to-bottom', () => {
  beforeEach(() => {
    useAssistantStore.setState({
      conversationId: 'c-1',
      messages: [],
      streaming: null,
      layoutMode: 'panel',
      totalCostUsd: 0,
    });
  });

  function renderThread() {
    return render(
      <MemoryRouter>
        <ConversationThread orgId="org-1" flowId="flow-1" />
      </MemoryRouter>,
    );
  }

  it('containerRef is attached and renders without throwing', () => {
    // Smoke test: component mounts cleanly when messages is empty.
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

    // After effect runs, scrollTop should equal scrollHeight (1000).
    expect(getScrollTop()).toBe(1000);
  });

  it('does not scroll when user has scrolled up away from bottom', () => {
    const { container } = renderThread();

    const el = container.firstElementChild as HTMLElement;
    const { getScrollTop, setScrollTop } = mockScrollable(el);

    // Simulate user scrolling up — distance from bottom > 50px.
    setScrollTop(0);
    act(() => {
      el.dispatchEvent(new Event('scroll', { bubbles: true }));
    });

    const scrollTopBeforeAppend = getScrollTop();

    // Now append a new message — should NOT move scrollTop.
    act(() => {
      useAssistantStore.setState({ messages: [makeMessage('m-1'), makeMessage('m-2')] });
    });

    expect(getScrollTop()).toBe(scrollTopBeforeAppend);
  });
});
