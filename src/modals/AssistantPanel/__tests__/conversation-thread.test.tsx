import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ConversationThread } from '../conversation-thread';
import { useAssistantStore } from '../../../stores/assistantStore';
import { AssistMessageRoleENUM, AssistToolNameENUM } from '../../../api/assist/types';
import type { PanelBlock } from '../../../api/assist/types';

vi.mock('../hooks/useAssistConversation', () => ({
  useAssistConversation: vi.fn(),
}));
// Default: undo unavailable so it doesn't affect the T1 tool-group tests.
vi.mock('../hooks/useAssistUndo', () => ({
  useAssistUndo: vi.fn(() => ({
    available: false,
    messageId: undefined,
    preGraph: undefined,
    currentGraph: undefined,
    performUndo: vi.fn(),
    isUndoing: false,
  })),
}));
vi.mock('../blocks/TextBlock', () => ({ TextBlock: () => <div data-testid="text-block" /> }));
vi.mock('../blocks/ErrorBlock', () => ({ ErrorBlock: () => <div data-testid="error-block" /> }));
vi.mock('../blocks/FormPromptBlock', () => ({ FormPromptBlock: () => null }));
vi.mock('../blocks/FormSubmissionBlock', () => ({ FormSubmissionBlock: () => null }));

function makeMessage(id: string, blocks: PanelBlock[] = [{ kind: 'text', text: 'hi' }]) {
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
    const blocks: PanelBlock[] = [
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
    // With the summary feature, graph-mutation tools render a recap; SEARCH_COMPONENTS
    // is read-only so only ADD_NODE + ADD_EDGE contribute → "Added 1 node · added 1 connection".
    expect(groups[0]!.textContent).toContain('Added 1 node');
    const pairs = groups[0]!.querySelectorAll('[data-testid="assist-tool-pair"]');
    expect(pairs.length).toBe(3);
  });

  it('uses singular "tool call" label for a single pair', () => {
    const blocks: PanelBlock[] = [
      { kind: 'tool-call', callId: 'c1', toolName: AssistToolNameENUM.SEARCH_COMPONENTS, args: {} },
      { kind: 'tool-result', callId: 'c1', result: {} },
    ];
    useAssistantStore.setState({ messages: [makeMessage('m-1', blocks)] });
    const { container } = renderThread();
    const summary = container.querySelector('[data-testid="assist-tool-group"] summary');
    expect(summary?.textContent).toBe('1 tool call');
  });

  it('splits into separate groups when a text block appears between tool loops', () => {
    const blocks: PanelBlock[] = [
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
    // First group: SEARCH_COMPONENTS only (read-only) → count fallback.
    expect(groups[0]!.textContent).toContain('1 tool call');
    // Second group: ADD_NODE + ADD_EDGE → action recap.
    expect(groups[1]!.textContent).toContain('Added 1 node');
  });

  it('shows pending pulse for an unresolved tool-call (no matching result yet)', () => {
    const blocks: PanelBlock[] = [
      { kind: 'tool-call', callId: 'c1', toolName: AssistToolNameENUM.SEARCH_COMPONENTS, args: {} },
    ];
    useAssistantStore.setState({ messages: [makeMessage('m-1', blocks)] });
    const { container } = renderThread();
    const groups = container.querySelectorAll('[data-testid="assist-tool-group"]');
    expect(groups.length).toBe(1);
    // No Check icon (no result yet) — animate-ping pulse is rendered instead.
    expect(groups[0]!.querySelector('.animate-ping')).not.toBeNull();
  });

  it('matches a tool-result back to its call after a group-closing block (parallel batch)', () => {
    // svc emits every tool-call of a parallel batch before any result. A
    // SUGGEST_PRO_SERVICE_QUOTE in the batch closes the open group, so ADD_NODE's
    // result arrives when no group is open. It must still land on its call —
    // otherwise the call pulses "pending" forever and the summary miscounts.
    const blocks: PanelBlock[] = [
      { kind: 'tool-call', callId: 'c1', toolName: AssistToolNameENUM.ADD_NODE, args: {} },
      {
        kind: 'tool-call',
        callId: 'c2',
        toolName: AssistToolNameENUM.SUGGEST_PRO_SERVICE_QUOTE,
        args: {},
      },
      { kind: 'tool-result', callId: 'c2', result: { reason: 'This flow is intricate.' } },
      { kind: 'tool-result', callId: 'c1', result: {} },
    ];
    useAssistantStore.setState({ messages: [makeMessage('m-1', blocks)] });
    const { container } = renderThread();
    const group = container.querySelector('[data-testid="assist-tool-group"]');
    expect(group).not.toBeNull();
    // Result landed: no pending pulse, and the summary counts the node.
    expect(group!.querySelector('.animate-ping')).toBeNull();
    expect(group!.textContent).toContain('Added 1 node');
  });

  it('does not steal a late result into a group opened after the close', () => {
    // c1's result must fill c1's slot in the FIRST group, leaving the second
    // group's own pending call untouched.
    const blocks: PanelBlock[] = [
      { kind: 'tool-call', callId: 'c1', toolName: AssistToolNameENUM.ADD_NODE, args: {} },
      { kind: 'text', text: 'thinking' },
      { kind: 'tool-call', callId: 'c2', toolName: AssistToolNameENUM.ADD_EDGE, args: {} },
      { kind: 'tool-result', callId: 'c1', result: {} },
    ];
    useAssistantStore.setState({ messages: [makeMessage('m-1', blocks)] });
    const { container } = renderThread();
    const groups = container.querySelectorAll('[data-testid="assist-tool-group"]');
    expect(groups.length).toBe(2);
    expect(groups[0]!.querySelector('.animate-ping')).toBeNull();
    expect(groups[1]!.querySelector('.animate-ping')).not.toBeNull();
  });

  it('renders a failed indicator (not a success check) for a tool-result with { error: { code, message } }', () => {
    const blocks: PanelBlock[] = [
      { kind: 'tool-call', callId: 'c1', toolName: AssistToolNameENUM.ADD_NODE, args: {} },
      {
        kind: 'tool-result',
        callId: 'c1',
        result: { error: { code: 'tool_permission_denied', message: 'Not allowed' } },
        isError: true,
      },
    ];
    useAssistantStore.setState({ messages: [makeMessage('m-1', blocks)] });
    const { container } = renderThread();
    const group = container.querySelector('[data-testid="assist-tool-group"]');
    expect(group).not.toBeNull();

    // Must show the failure icon, not the success check.
    expect(group!.querySelector('[data-testid="assist-tool-error-icon"]')).not.toBeNull();

    // The humanized message for tool_permission_denied must appear.
    const errMsg = group!.querySelector('[data-testid="assist-tool-error-message"]');
    expect(errMsg).not.toBeNull();
    expect(errMsg!.textContent).toBe("You don't have permission to do that.");
  });

  it('keeps the raw server message alongside the humanized headline for a known code', () => {
    const blocks: PanelBlock[] = [
      { kind: 'tool-call', callId: 'c1', toolName: AssistToolNameENUM.ADD_NODE, args: {} },
      {
        kind: 'tool-result',
        callId: 'c1',
        result: {
          error: { code: 'tool_permission_denied', message: 'FLOW_EDIT required on flow-1' },
        },
        isError: true,
      },
    ];
    useAssistantStore.setState({ messages: [makeMessage('m-1', blocks)] });
    const { container } = renderThread();
    const pair = container.querySelector('[data-testid="assist-tool-pair"]')!;
    expect(pair.querySelector('[data-testid="assist-tool-error-message"]')!.textContent).toBe(
      "You don't have permission to do that.",
    );
    expect(pair.querySelector('[data-testid="assist-tool-error-detail"]')!.textContent).toBe(
      'tool_permission_denied: FLOW_EDIT required on flow-1',
    );
  });

  it('does not drop the server message when the error code has no i18n entry', () => {
    const blocks: PanelBlock[] = [
      { kind: 'tool-call', callId: 'c1', toolName: AssistToolNameENUM.ADD_NODE, args: {} },
      {
        kind: 'tool-result',
        callId: 'c1',
        result: { error: { code: 'unmapped_code_xyz', message: 'Vertex slug already taken' } },
        isError: true,
      },
    ];
    useAssistantStore.setState({ messages: [makeMessage('m-1', blocks)] });
    const { container } = renderThread();
    const pair = container.querySelector('[data-testid="assist-tool-pair"]')!;
    // The headline degrades to the generic "Assistant error: <code>" copy…
    expect(pair.querySelector('[data-testid="assist-tool-error-message"]')!.textContent).toBe(
      'Assistant error: unmapped_code_xyz',
    );
    // …so the message is the ONLY diagnostic left — it must still be shown.
    expect(pair.querySelector('[data-testid="assist-tool-error-detail"]')!.textContent).toContain(
      'Vertex slug already taken',
    );
  });

  it('renders a failed indicator for a tool-result with { error: string }', () => {
    const blocks: PanelBlock[] = [
      { kind: 'tool-call', callId: 'c1', toolName: AssistToolNameENUM.ADD_EDGE, args: {} },
      {
        kind: 'tool-result',
        callId: 'c1',
        result: { error: 'Something went wrong internally' },
        isError: true,
      },
    ];
    useAssistantStore.setState({ messages: [makeMessage('m-1', blocks)] });
    const { container } = renderThread();
    const pair = container.querySelector('[data-testid="assist-tool-pair"]');
    expect(pair!.querySelector('[data-testid="assist-tool-error-icon"]')).not.toBeNull();
    expect(pair!.querySelector('[data-testid="assist-tool-error-message"]')!.textContent).toBe(
      'Something went wrong internally',
    );
  });

  it('renders a success check (not a failed indicator) for a tool-result without error', () => {
    const blocks: PanelBlock[] = [
      { kind: 'tool-call', callId: 'c1', toolName: AssistToolNameENUM.SEARCH_COMPONENTS, args: {} },
      { kind: 'tool-result', callId: 'c1', result: { nodes: [] } },
    ];
    useAssistantStore.setState({ messages: [makeMessage('m-1', blocks)] });
    const { container } = renderThread();
    const pair = container.querySelector('[data-testid="assist-tool-pair"]');
    // No error icon.
    expect(pair!.querySelector('[data-testid="assist-tool-error-icon"]')).toBeNull();
    // No error message.
    expect(pair!.querySelector('[data-testid="assist-tool-error-message"]')).toBeNull();
    // No pending pulse — result has arrived.
    expect(pair!.querySelector('.animate-ping')).toBeNull();
  });

  it('auto-expands the group when any pair has a failed result', () => {
    const blocks: PanelBlock[] = [
      { kind: 'tool-call', callId: 'c1', toolName: AssistToolNameENUM.ADD_NODE, args: {} },
      {
        kind: 'tool-result',
        callId: 'c1',
        result: { error: { code: 'tool_permission_denied', message: 'Denied' } },
        isError: true,
      },
    ];
    useAssistantStore.setState({ messages: [makeMessage('m-1', blocks)] });
    const { container } = renderThread();
    const group = container.querySelector('[data-testid="assist-tool-group"]');
    // The `open` attribute must be present so the group is expanded by default.
    expect((group as HTMLDetailsElement).open).toBe(true);
  });
});

describe('ConversationThread signing-secret blocks', () => {
  beforeEach(resetStore);

  it('renders the signing secret from a trigger-secret block and hides it on the delivered marker', () => {
    // Live reveal block (in-memory only — plaintext present)
    useAssistantStore.setState({
      messages: [
        makeMessage('m-1', [
          {
            kind: 'trigger-secret',
            vertexId: 'v1',
            componentId: 'adp.adp_trigger',
            signingSecret: 'sig-xyz',
          },
        ]),
      ],
    });
    const { getByText, getByRole, queryByText } = renderThread();
    expect(getByText('sig-xyz')).toBeInTheDocument();
    expect(getByRole('button', { name: /copy/i })).toBeInTheDocument();

    // Switch to the persisted delivered-marker (no plaintext)
    act(() => {
      useAssistantStore.setState({
        messages: [
          makeMessage('m-2', [
            {
              kind: 'trigger-secret-delivered',
              vertexId: 'v1',
              componentId: 'adp.adp_trigger',
            },
          ]),
        ],
      });
    });
    expect(queryByText('sig-xyz')).toBeNull();
    expect(getByText(/shown once/i)).toBeInTheDocument();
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

describe('ConversationThread — warning blocks', () => {
  beforeEach(resetStore);

  it('renders a live-only `warning` block with its localized headline and code', () => {
    const { getByTestId } = renderThread();
    act(() => {
      useAssistantStore.setState({
        messages: [
          makeMessage('m-1', [
            { kind: 'warning', code: 'partial_catalog', message: 'Some connectors were unavailable.' },
          ]),
        ],
      });
    });
    const block = getByTestId('assist-warning-block');
    // Falls back to the generic warning headline for an unmapped code, and
    // always shows the raw `code: message` debug line — same shape as ErrorBlock.
    expect(block.textContent).toContain('partial_catalog');
    expect(block.textContent).toContain('Some connectors were unavailable.');
  });
});
