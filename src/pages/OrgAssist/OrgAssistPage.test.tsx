import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OrgAssistPage } from './OrgAssistPage';
import { useOrgAssistStore } from '@/stores/orgAssistStore';
import { useAlertStore } from '@/stores/alertStore';
import { AssistMessageRoleENUM, type AssistMessageDTO } from '@/api/assist/types';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

vi.mock('@/auth/useActiveOrgId', () => ({
  useActiveOrgId: () => 'org-1',
}));

// Spy on navigation while keeping MemoryRouter/Routes/Route/useParams real.
const navigateMock = vi.fn();
vi.mock('react-router', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return { ...actual, useNavigate: () => navigateMock };
});

const fetchOrgConversationByIdMock = vi.fn();
const fetchOrgConversationsMock = vi.fn();
const deleteOrgConversationMock = vi.fn();

vi.mock('@/api/orgAssist', () => ({
  fetchOrgConversationById: (...args: unknown[]) => fetchOrgConversationByIdMock(...args),
  fetchOrgConversations: (...args: unknown[]) => fetchOrgConversationsMock(...args),
  deleteOrgConversation: (...args: unknown[]) => deleteOrgConversationMock(...args),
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

function emptyConversation(id = 'conv-1') {
  return {
    id,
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

/** A fixed id used by tests that need an existing-conversation route so the
 * URL→store sync effect's `/assist is always blank` reset does not clobber
 * store state (streaming, pendingBuild) seeded before render. */
const FIXED_ID = 'conv-fixed';

function renderPage(initialPath = '/assist') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <QueryClientProvider client={qc}>
        <Routes>
          <Route path="/assist" element={<OrgAssistPage />} />
          <Route path="/assist/:conversationId" element={<OrgAssistPage />} />
        </Routes>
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
    fetchOrgConversationByIdMock.mockReset();
    fetchOrgConversationsMock.mockReset();
    deleteOrgConversationMock.mockReset();
    navigateMock.mockReset();

    fetchOrgConversationByIdMock.mockResolvedValue(emptyConversation(FIXED_ID));
    fetchOrgConversationsMock.mockResolvedValue({ items: [], nextCursor: null });

    useOrgAssistStore.setState({
      conversationId: null,
      messages: [],
      streaming: null,
      totalCostUsd: 0,
      composerDraft: '',
      pendingBuild: null,
    });
    useAlertStore.setState({ alerts: [] });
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

  // -------------------------------------------------------------------------
  // Blank landing state
  // -------------------------------------------------------------------------
  it('renders the BlankState with 3 chips at /assist and fetches no conversation', async () => {
    renderPage('/assist');
    expect(await screen.findByTestId('org-assist-blank-state')).toBeInTheDocument();
    expect(screen.getByText('Summarize run failures from the last 7 days')).toBeInTheDocument();
    expect(screen.getByText('Help me build a new flow')).toBeInTheDocument();
    expect(screen.getByText('Check my connector health')).toBeInTheDocument();
    expect(fetchOrgConversationByIdMock).not.toHaveBeenCalled();
  });

  it('clicking a chip calls sendUserText with the chip text', async () => {
    renderPage('/assist');
    await userEvent.click(await screen.findByText('Help me build a new flow'));
    expect(sendUserTextMock).toHaveBeenCalledWith('Help me build a new flow');
  });

  it('renders messages from the store and hides BlankState when there are messages', async () => {
    // Seed BOTH conversationId (matching the route) and messages so the
    // by-id query's settle-guard (same conversation, fewer server messages
    // than the live store) skips overwriting them — the store is fed live by
    // SSE and can be ahead of the fetch, same as the shrink-guard covers.
    useOrgAssistStore.setState({
      conversationId: FIXED_ID,
      messages: [
        makeMessage({ role: AssistMessageRoleENUM.USER, blocks: [{ kind: 'text', text: 'What flows do I have?' }] }),
        makeMessage({ blocks: [{ kind: 'text', text: 'You have 3 active flows.' }] }),
      ],
    });
    renderPage(`/assist/${FIXED_ID}`);
    expect(await screen.findByText('What flows do I have?')).toBeInTheDocument();
    expect(screen.getByText('You have 3 active flows.')).toBeInTheDocument();
    expect(screen.queryByTestId('org-assist-blank-state')).not.toBeInTheDocument();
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

  // -------------------------------------------------------------------------
  // Streaming UI — mounted on an existing-conversation route so the
  // /assist-is-always-blank reset effect does not wipe the pre-seeded
  // streaming state on mount.
  // -------------------------------------------------------------------------
  it('disables the composer and shows a Stop button while streaming', async () => {
    useOrgAssistStore.setState({
      streaming: { messageId: 'm-inflight', pendingFormCallId: null },
    });
    renderPage(`/assist/${FIXED_ID}`);
    const input = await screen.findByTestId('org-assist-input');
    expect(input).toBeDisabled();
    expect(screen.getByRole('button', { name: /stop the assistant/i })).toBeEnabled();
    expect(screen.queryByRole('button', { name: /send/i })).not.toBeInTheDocument();
  });

  it('calls abort and refetches conversation when Stop is clicked', async () => {
    useOrgAssistStore.setState({
      streaming: { messageId: 'm-inflight', pendingFormCallId: null },
    });
    renderPage(`/assist/${FIXED_ID}`);
    await screen.findByTestId('org-assist-page');
    await userEvent.click(screen.getByRole('button', { name: /stop the assistant/i }));
    expect(abortMock).toHaveBeenCalledOnce();
  });

  it('shows a thinking indicator while streaming without a pending form', async () => {
    useOrgAssistStore.setState({
      streaming: { messageId: 'm-inflight', pendingFormCallId: null },
    });
    renderPage(`/assist/${FIXED_ID}`);
    expect(await screen.findByTestId('org-assist-thinking')).toBeInTheDocument();
  });

  it('does not show thinking when pendingFormCallId is set (waiting for user input)', async () => {
    useOrgAssistStore.setState({
      streaming: { messageId: 'm-inflight', pendingFormCallId: 'cf-1' },
    });
    renderPage(`/assist/${FIXED_ID}`);
    await screen.findByTestId('org-assist-page');
    expect(screen.queryByTestId('org-assist-thinking')).not.toBeInTheDocument();
  });

  // -------------------------------------------------------------------------
  // /assist/:conversationId — fetch by id, hydrate, 404 handling
  // -------------------------------------------------------------------------
  it('at /assist/:id fetches the conversation by id and hydrates the store', async () => {
    const conv = {
      ...emptyConversation('conv-loaded'),
      messages: [
        makeMessage({ id: 'm-preloaded', blocks: [{ kind: 'text' as const, text: 'Pre-loaded message' }] }),
      ],
    };
    fetchOrgConversationByIdMock.mockResolvedValueOnce(conv);
    renderPage('/assist/conv-loaded');
    expect(await screen.findByText('Pre-loaded message')).toBeInTheDocument();
    expect(fetchOrgConversationByIdMock).toHaveBeenCalledWith('org-1', 'conv-loaded');
    expect(useOrgAssistStore.getState().conversationId).toBe('conv-loaded');
  });

  it('fetch failure (404) navigates back to /assist and shows an error alert', async () => {
    fetchOrgConversationByIdMock.mockRejectedValueOnce(new Error('Not Found'));
    renderPage('/assist/conv-missing');
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/assist', { replace: true }));
    expect(
      useAlertStore.getState().alerts.some((a) => a.title === 'That conversation is no longer available.'),
    ).toBe(true);
  });

  it('sets the store conversationId mid-stream and replaces the URL with /assist/<id>', async () => {
    renderPage('/assist');
    await screen.findByTestId('org-assist-blank-state');
    // Simulate the SSE hook's conversation-meta frame lazily claiming an id.
    act(() => {
      useOrgAssistStore.getState().setConversationId('conv-mid');
    });
    await waitFor(() =>
      expect(navigateMock).toHaveBeenCalledWith('/assist/conv-mid', { replace: true }),
    );
  });

  // -------------------------------------------------------------------------
  // Bug A — auto-build handoff: navigate into the canvas builder once the org
  // turn finishes streaming. Mounted on an existing-conversation route so the
  // blank-reset effect doesn't clear pendingBuild before the handoff effect runs.
  // -------------------------------------------------------------------------
  it('navigates into the flow builder with the seed once a build is pending and streaming has ended', async () => {
    useOrgAssistStore.setState({
      pendingBuild: { flowId: 'flow-9', name: 'My Flow', seedPrompt: 'seed me' },
      streaming: null,
    });
    renderPage(`/assist/${FIXED_ID}`);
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
    renderPage(`/assist/${FIXED_ID}`);
    await screen.findByTestId('org-assist-page');
    await new Promise((r) => setTimeout(r, 40));
    expect(navigateMock).not.toHaveBeenCalledWith('/flows/flow-9', {
      state: { assistSeedPrompt: 'seed me' },
    });
    // The intent is retained so it can fire when streaming clears.
    expect(useOrgAssistStore.getState().pendingBuild).not.toBeNull();
  });
});
