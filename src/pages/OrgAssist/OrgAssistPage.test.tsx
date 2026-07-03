import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OrgAssistPage } from './OrgAssistPage';
import { useOrgAssistStore } from '@/stores/orgAssistStore';
import { AssistMessageRoleENUM, type AssistMessageDTO } from '@/api/assist/types';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

vi.mock('@/auth/useActiveOrgId', () => ({
  useActiveOrgId: () => 'org-1',
}));

// Spy on navigation while keeping MemoryRouter and the rest of react-router.
const navigateMock = vi.fn();
vi.mock('react-router', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return { ...actual, useNavigate: () => navigateMock };
});

const fetchOrgConversationMock = vi.fn();
const postOrgGreetMock = vi.fn();
const postOrgResetMock = vi.fn();

vi.mock('@/api/orgAssist', () => ({
  fetchOrgConversation: (...args: unknown[]) => fetchOrgConversationMock(...args),
  postOrgGreet: (...args: unknown[]) => postOrgGreetMock(...args),
  postOrgReset: (...args: unknown[]) => postOrgResetMock(...args),
  orgMessagesUrl: (orgId: string) => `/organizations/${orgId}/assist/messages`,
}));

// Stub the SSE hook — its consume() calls fetchEventSource which errors in jsdom
const sendUserTextMock = vi.fn();
const submitFormMock = vi.fn();
const abortMock = vi.fn();

vi.mock('./useOrgAssistStream', () => ({
  useOrgAssistStream: () => ({
    sendUserText: sendUserTextMock,
    submitForm: submitFormMock,
    abort: abortMock,
  }),
}));

// Stub connector instances (used by OrgFormPromptBlock)
vi.mock('@/api/connectors/useConnectorInstances', () => ({
  useConnectorInstances: () => ({ data: [] }),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function emptyConversation() {
  return {
    id: 'conv-1',
    organizationId: 'org-1',
    createdByUserId: 'u-1',
    greeted: false,
    archived: false,
    createdAt: '2026-06-14T00:00:00.000Z',
    updatedAt: '2026-06-14T00:00:00.000Z',
    messages: [],
  };
}

function makeMessage(overrides: Partial<AssistMessageDTO> = {}): AssistMessageDTO {
  return {
    id: `m-${Date.now()}`,
    conversationId: 'conv-1',
    organizationId: 'org-1',
    role: AssistMessageRoleENUM.ASSISTANT,
    blocks: [{ kind: 'text', text: 'Hello from the org assistant!' }],
    inputTokens: null,
    outputTokens: null,
    cacheCreationTokens: null,
    cacheReadTokens: null,
    costUsd: null,
    modelId: null,
    createdAt: '2026-06-14T00:00:00.000Z',
    ...overrides,
  };
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter initialEntries={['/assist']}>
      <QueryClientProvider client={qc}>
        <OrgAssistPage />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('OrgAssistPage', () => {
  beforeEach(() => {
    sendUserTextMock.mockReset();
    submitFormMock.mockReset();
    abortMock.mockReset();
    fetchOrgConversationMock.mockReset();
    postOrgGreetMock.mockReset();
    postOrgResetMock.mockReset();
    navigateMock.mockReset();

    fetchOrgConversationMock.mockResolvedValue(emptyConversation());
    postOrgGreetMock.mockResolvedValue(
      makeMessage({ id: 'm-greet', blocks: [{ kind: 'text', text: 'Hi! I am the org assistant.' }] }),
    );

    useOrgAssistStore.setState({
      conversationId: null,
      messages: [],
      streaming: null,
      totalCostUsd: 0,
      composerDraft: '',
      pendingBuild: null,
    });
  });

  it('renders the page title and composer', async () => {
    renderPage();
    expect(await screen.findByTestId('org-assist-page')).toBeInTheDocument();
    expect(screen.getByTestId('org-assist-composer')).toBeInTheDocument();
    expect(screen.getByTestId('org-assist-input')).toBeInTheDocument();
  });

  // WEB-XUX-003: the composer input's only descriptive text used to be a
  // placeholder, which disappears on input and isn't a substitute for an
  // accessible name (WCAG 4.1.2 / 3.3.2).
  it('composer input has an accessible name via aria-label', async () => {
    renderPage();
    await screen.findByTestId('org-assist-page');
    expect(screen.getByRole('textbox', { name: 'Message the Assistant' })).toBeInTheDocument();
  });

  it('shows the empty state when there are no messages', async () => {
    // Prevent greet from resolving so the empty state remains visible
    postOrgGreetMock.mockReturnValue(new Promise(() => { /* never resolves */ }));
    renderPage();
    // Wait for the conversation to load (empty), then check the empty state
    await waitFor(() => expect(fetchOrgConversationMock).toHaveBeenCalledWith('org-1'));
    expect(await screen.findByTestId('org-assist-empty-state')).toBeInTheDocument();
  });

  it('renders messages from the store', async () => {
    useOrgAssistStore.setState({
      messages: [
        makeMessage({ role: AssistMessageRoleENUM.USER, blocks: [{ kind: 'text', text: 'What flows do I have?' }] }),
        makeMessage({ blocks: [{ kind: 'text', text: 'You have 3 active flows.' }] }),
      ],
    });
    renderPage();
    expect(await screen.findByText('What flows do I have?')).toBeInTheDocument();
    expect(screen.getByText('You have 3 active flows.')).toBeInTheDocument();
    // Empty state must not be shown when there are messages
    expect(screen.queryByTestId('org-assist-empty-state')).not.toBeInTheDocument();
  });

  it('sends a message via the org SSE stream when the user submits the composer', async () => {
    renderPage();
    const input = await screen.findByTestId('org-assist-input');
    await userEvent.type(input, 'List my flows');
    await userEvent.click(screen.getByRole('button', { name: /send/i }));
    expect(sendUserTextMock).toHaveBeenCalledWith('List my flows');
  });

  it('clears the composer draft after sending', async () => {
    renderPage();
    const input = await screen.findByTestId('org-assist-input');
    await userEvent.type(input, 'Hello');
    await userEvent.click(screen.getByRole('button', { name: /send/i }));
    await waitFor(() => {
      expect((input as HTMLTextAreaElement).value).toBe('');
    });
  });

  it('submits on Enter without Shift', async () => {
    renderPage();
    const input = await screen.findByTestId('org-assist-input');
    await userEvent.type(input, 'List my flows{enter}');
    expect(sendUserTextMock).toHaveBeenCalledWith('List my flows');
  });

  it('Shift+Enter inserts a newline and does NOT submit', async () => {
    renderPage();
    const input = await screen.findByTestId('org-assist-input');
    await userEvent.type(input, 'a{Shift>}{Enter}{/Shift}b');
    expect(sendUserTextMock).not.toHaveBeenCalled();
    expect((input as HTMLTextAreaElement).value).toContain('\n');
  });

  it('renders the composer as a textarea (multi-line capable)', async () => {
    renderPage();
    const input = await screen.findByTestId('org-assist-input');
    expect(input.tagName).toBe('TEXTAREA');
  });

  it('disables the composer and shows a Stop button while streaming', async () => {
    useOrgAssistStore.setState({
      streaming: { messageId: 'm-inflight', pendingFormCallId: null },
    });
    renderPage();
    const input = await screen.findByTestId('org-assist-input');
    expect(input).toBeDisabled();
    expect(screen.getByRole('button', { name: /stop the assistant/i })).toBeEnabled();
    expect(screen.queryByRole('button', { name: /send/i })).not.toBeInTheDocument();
  });

  it('calls abort and refetches conversation when Stop is clicked', async () => {
    useOrgAssistStore.setState({
      streaming: { messageId: 'm-inflight', pendingFormCallId: null },
    });
    renderPage();
    await screen.findByTestId('org-assist-page');
    await userEvent.click(screen.getByRole('button', { name: /stop the assistant/i }));
    expect(abortMock).toHaveBeenCalledOnce();
  });

  it('shows a thinking indicator while streaming without a pending form', async () => {
    useOrgAssistStore.setState({
      streaming: { messageId: 'm-inflight', pendingFormCallId: null },
    });
    renderPage();
    expect(await screen.findByTestId('org-assist-thinking')).toBeInTheDocument();
  });

  it('does not show thinking when pendingFormCallId is set (waiting for user input)', async () => {
    useOrgAssistStore.setState({
      streaming: { messageId: 'm-inflight', pendingFormCallId: 'cf-1' },
    });
    renderPage();
    await screen.findByTestId('org-assist-page');
    expect(screen.queryByTestId('org-assist-thinking')).not.toBeInTheDocument();
  });

  it('hydrates the store from fetchOrgConversation on mount', async () => {
    const conv = {
      ...emptyConversation(),
      id: 'conv-loaded',
      messages: [
        makeMessage({ id: 'm-preloaded', blocks: [{ kind: 'text' as const, text: 'Pre-loaded message' }] }),
      ],
    };
    fetchOrgConversationMock.mockResolvedValueOnce(conv);
    renderPage();
    expect(await screen.findByText('Pre-loaded message')).toBeInTheDocument();
    expect(useOrgAssistStore.getState().conversationId).toBe('conv-loaded');
  });

  it('calls postOrgGreet when the conversation loads with no assistant message', async () => {
    renderPage();
    await waitFor(() => expect(postOrgGreetMock).toHaveBeenCalledWith('org-1'));
  });

  it('does NOT call postOrgGreet when the conversation already has an assistant message', async () => {
    const conv = {
      ...emptyConversation(),
      messages: [makeMessage({ role: AssistMessageRoleENUM.ASSISTANT })],
    };
    fetchOrgConversationMock.mockResolvedValueOnce(conv);
    renderPage();
    await waitFor(() => expect(fetchOrgConversationMock).toHaveBeenCalledOnce());
    // Give greet effect a chance to fire if it was going to
    await new Promise((r) => setTimeout(r, 50));
    expect(postOrgGreetMock).not.toHaveBeenCalled();
  });

  it('renders the Reset button', async () => {
    renderPage();
    expect(await screen.findByTestId('org-assist-reset')).toBeInTheDocument();
  });

  // -------------------------------------------------------------------------
  // Bug A — auto-build handoff: navigate into the canvas builder once the org
  // turn finishes streaming.
  // -------------------------------------------------------------------------
  it('navigates into the flow builder with the seed once a build is pending and streaming has ended', async () => {
    useOrgAssistStore.setState({
      pendingBuild: { flowId: 'flow-9', name: 'My Flow', seedPrompt: 'seed me' },
      streaming: null,
    });
    renderPage();
    await waitFor(() =>
      expect(navigateMock).toHaveBeenCalledWith('/flows/flow-9', {
        state: { assistSeedPrompt: 'seed me' },
      }),
    );
    expect(useOrgAssistStore.getState().pendingBuild).toBeNull();
  });

  it('does NOT navigate while the org turn is still streaming', async () => {
    useOrgAssistStore.setState({
      pendingBuild: { flowId: 'flow-9', name: 'My Flow', seedPrompt: 'seed me' },
      streaming: { messageId: 'm-inflight', pendingFormCallId: null },
    });
    renderPage();
    await screen.findByTestId('org-assist-page');
    await new Promise((r) => setTimeout(r, 40));
    expect(navigateMock).not.toHaveBeenCalled();
    // The intent is retained so it can fire when streaming clears.
    expect(useOrgAssistStore.getState().pendingBuild).not.toBeNull();
  });

  // -------------------------------------------------------------------------
  // Bug B — returning to /assist must reflect the server's current active
  // conversation, not a stale cached pre-reset one.
  // -------------------------------------------------------------------------
  it('reflects the current server conversation on remount instead of a stale cached chat', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const ui = (
      <MemoryRouter initialEntries={['/assist']}>
        <QueryClientProvider client={qc}>
          <OrgAssistPage />
        </QueryClientProvider>
      </MemoryRouter>
    );

    // First visit: server returns the "old" conversation.
    fetchOrgConversationMock.mockResolvedValue({
      ...emptyConversation(),
      id: 'conv-old',
      messages: [makeMessage({ id: 'mo', blocks: [{ kind: 'text' as const, text: 'OLD chat' }] })],
    });
    const first = render(ui);
    expect(await screen.findByText('OLD chat')).toBeInTheDocument();
    first.unmount();

    // Server now has a different active conversation (e.g. after reset + build).
    fetchOrgConversationMock.mockResolvedValue({
      ...emptyConversation(),
      id: 'conv-new',
      messages: [makeMessage({ id: 'mn', blocks: [{ kind: 'text' as const, text: 'NEW chat' }] })],
    });
    render(ui);
    expect(await screen.findByText('NEW chat')).toBeInTheDocument();
    expect(screen.queryByText('OLD chat')).not.toBeInTheDocument();
    expect(useOrgAssistStore.getState().conversationId).toBe('conv-new');
  });
});
