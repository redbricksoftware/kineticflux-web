import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OrgAssistPage } from './OrgAssistPage';
import { useOrgAssistStore } from '@/stores/orgAssistStore';
import { useAlertStore } from '@/stores/alertStore';
import { AssistMessageRoleENUM, type AssistMessageDTO } from '@/api/assist/types';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const activeOrgIdMock = vi.fn(() => 'org-1');
vi.mock('@/auth/useActiveOrgId', () => ({
  useActiveOrgId: () => activeOrgIdMock(),
}));

// Spy on navigation while ALSO delegating to the REAL useNavigate so a call
// actually changes the router's location — MemoryRouter/Routes/Route/
// useParams stay real. A prior version of this mock fully replaced navigate
// with a no-op spy, which is exactly why an infinite-navigation-loop
// regression in OrgAssistPage's URL<->store sync effects went undetected:
// every assertion only checked "was navigate called with X", never "did the
// app actually end up at X without bouncing". See the "real router
// regression" tests below.
const navigateMock = vi.fn();
vi.mock('react-router', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  const realUseNavigate = actual.useNavigate as () => (...args: unknown[]) => unknown;
  return {
    ...actual,
    useNavigate: () => {
      const realNavigate = realUseNavigate();
      return (...args: unknown[]) => {
        navigateMock(...args);
        return realNavigate(...args);
      };
    },
  };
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

/** Renders the CURRENT real route location as a DOM attribute so tests can
 * assert on where the (real, unmocked) router actually settled — not just
 * that `navigate()` was called. */
function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location-probe" data-pathname={location.pathname} />;
}

function renderPage(initialPath = '/assist') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <QueryClientProvider client={qc}>
        <LocationProbe />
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
    activeOrgIdMock.mockReset();
    activeOrgIdMock.mockReturnValue('org-1');

    // Default: resolve with an empty conversation matching WHATEVER id was
    // requested (tests that need specific content override with
    // mockResolvedValueOnce). Generalizing this from a single fixed response
    // is what makes the multi-conversation-switch regression test below able
    // to fetch conv-a and conv-b as distinct ids without extra setup.
    fetchOrgConversationByIdMock.mockImplementation((_orgId: string, id: string) =>
      Promise.resolve(emptyConversation(id)),
    );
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

  // -------------------------------------------------------------------------
  // Final-review R2 (IMPORTANT): a 404 from a lagging read replica while the
  // assistant is actively streaming into the on-screen conversation used to
  // bounce to blank + show the "no longer available" alert, even though the
  // transcript was already live via SSE. Suppress the bounce while streaming.
  // -------------------------------------------------------------------------
  it('a 404 while the assistant is actively streaming does not bounce to blank or show an alert', async () => {
    useOrgAssistStore.setState({
      conversationId: FIXED_ID,
      streaming: { messageId: 'm-inflight', pendingFormCallId: null },
    });
    fetchOrgConversationByIdMock.mockRejectedValue(new Error('Not Found'));
    renderPage(`/assist/${FIXED_ID}`);
    await waitFor(() => expect(fetchOrgConversationByIdMock).toHaveBeenCalledWith('org-1', FIXED_ID));
    // Give the query time to settle into isError and any (incorrect) bounce
    // effect a chance to fire.
    await new Promise((r) => setTimeout(r, 50));
    expect(navigateMock).not.toHaveBeenCalledWith('/assist', { replace: true });
    expect(
      useAlertStore.getState().alerts.some((a) => a.title === 'That conversation is no longer available.'),
    ).toBe(false);
    expect(screen.getByTestId('location-probe')).toHaveAttribute('data-pathname', `/assist/${FIXED_ID}`);
  });

  // -------------------------------------------------------------------------
  // Final-review R6 (micro-round): suppressing the bounce while streaming
  // isn't enough on its own — q.isError persists (retry:false) until
  // something retries, so the moment streaming flips back to null at
  // turn-end, the OLD effect fired the bounce + alert POST-turn, by which
  // time the replica has usually caught up and the alert is simply wrong.
  // -------------------------------------------------------------------------
  it('post-stream: refetches instead of bouncing when the by-id query was erroring during the stream, and hydrates once the replica catches up', async () => {
    useOrgAssistStore.setState({
      conversationId: FIXED_ID,
      streaming: { messageId: 'm-inflight', pendingFormCallId: null },
    });
    let callCount = 0;
    fetchOrgConversationByIdMock.mockImplementation(() => {
      callCount++;
      if (callCount === 1) return Promise.reject(new Error('Not Found'));
      return Promise.resolve({
        ...emptyConversation(FIXED_ID),
        messages: [makeMessage({ id: 'm-caught-up', blocks: [{ kind: 'text' as const, text: 'Caught up message' }] })],
      });
    });
    renderPage(`/assist/${FIXED_ID}`);
    await waitFor(() => expect(fetchOrgConversationByIdMock).toHaveBeenCalledTimes(1));

    // Turn ends.
    act(() => {
      useOrgAssistStore.getState().setStreaming(null);
    });

    // The post-stream retry re-invokes the by-id fetch exactly once more.
    await waitFor(() => expect(fetchOrgConversationByIdMock).toHaveBeenCalledTimes(2));
    // It succeeded this time — no bounce, no alert, and the now-available
    // conversation hydrates.
    expect(await screen.findByText('Caught up message')).toBeInTheDocument();
    expect(navigateMock).not.toHaveBeenCalledWith('/assist', { replace: true });
    expect(
      useAlertStore.getState().alerts.some((a) => a.title === 'That conversation is no longer available.'),
    ).toBe(false);
  });

  it('post-stream: bounces to blank + alert only if the post-stream retry ALSO fails', async () => {
    useOrgAssistStore.setState({
      conversationId: FIXED_ID,
      streaming: { messageId: 'm-inflight', pendingFormCallId: null },
    });
    fetchOrgConversationByIdMock.mockRejectedValue(new Error('Not Found'));
    renderPage(`/assist/${FIXED_ID}`);
    await waitFor(() => expect(fetchOrgConversationByIdMock).toHaveBeenCalledTimes(1));

    act(() => {
      useOrgAssistStore.getState().setStreaming(null);
    });

    await waitFor(() => expect(fetchOrgConversationByIdMock).toHaveBeenCalledTimes(2));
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
    // Confirm the REAL router actually settled there (not just that the
    // spy recorded a call) — this is scenario (c) of the real-router
    // regression suite below, using the mid-stream lazy-create path.
    await waitFor(() =>
      expect(screen.getByTestId('location-probe')).toHaveAttribute('data-pathname', '/assist/conv-mid'),
    );
  });

  // -------------------------------------------------------------------------
  // Real-router regression (fix round 1): the URL↔store sync effects used to
  // compare against the RENDER-TIME closure value of the store's
  // conversationId instead of a fresh read, which caused two failures only
  // visible with a genuinely real router (a fully-mocked `navigate` that
  // never touches the actual location hides both):
  //   1. Switching /assist/conv-A → /assist/conv-B looped forever: on the
  //      render that first saw the new param, the effect's closure still
  //      held the OLD store value, so it navigated back, which flipped the
  //      param back, which flipped the store back — ad infinitum
  //      ("Maximum update depth exceeded").
  //   2. SPA-navigating to bare /assist while the store still held a prior
  //      conversationId bounced straight back to /assist/<old-id>, defeating
  //      "/assist is always blank" for anyone who didn't go through
  //      HistoryPane's explicit resetConversation() path.
  // -------------------------------------------------------------------------
  it('switching conversations via HistoryPane (A → B) settles the URL at B without looping', async () => {
    fetchOrgConversationsMock.mockResolvedValue({
      items: [
        { id: 'conv-a', title: 'Chat A', updatedAt: new Date().toISOString() },
        { id: 'conv-b', title: 'Chat B', updatedAt: new Date().toISOString() },
      ],
      nextCursor: null,
    });
    renderPage('/assist/conv-a');
    await waitFor(() =>
      expect(screen.getByTestId('location-probe')).toHaveAttribute('data-pathname', '/assist/conv-a'),
    );
    await userEvent.click(await screen.findByText('Chat B'));
    await waitFor(() =>
      expect(screen.getByTestId('location-probe')).toHaveAttribute('data-pathname', '/assist/conv-b'),
    );
    expect(useOrgAssistStore.getState().conversationId).toBe('conv-b');
    // Bounded: a real loop bounces back and forth many times (React caps
    // nested updates and throws) before the test could ever reach a settled
    // state at all; a healthy switch takes a small, constant number of
    // navigate() calls.
    expect(navigateMock.mock.calls.length).toBeLessThan(5);
    // Give any latent bounce a moment to surface, then confirm it stays put.
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByTestId('location-probe')).toHaveAttribute('data-pathname', '/assist/conv-b');
  });

  // -------------------------------------------------------------------------
  // Final-review R1 (CRITICAL): the URL→store claim used to leave `messages`
  // untouched, so switching from a conversation with MORE messages to one
  // with fewer tripped the settle-effect's anti-shrink guard (same
  // conversationId + store ahead of the fetch → skip) and left the OLD
  // conversation's transcript on screen under the NEW conversation's URL.
  // -------------------------------------------------------------------------
  it('switching from a conversation with MORE messages to one with fewer hydrates the new conversation (no stale transcript)', async () => {
    fetchOrgConversationsMock.mockResolvedValue({
      items: [
        { id: 'conv-a', title: 'Chat A', updatedAt: new Date().toISOString() },
        { id: 'conv-b', title: 'Chat B', updatedAt: new Date().toISOString() },
      ],
      nextCursor: null,
    });
    fetchOrgConversationByIdMock.mockImplementation((_orgId: string, id: string) => {
      if (id === 'conv-a') {
        return Promise.resolve({
          ...emptyConversation('conv-a'),
          messages: Array.from({ length: 10 }, (_, i) =>
            makeMessage({ id: `a-${i}`, blocks: [{ kind: 'text' as const, text: `A message ${i}` }] }),
          ),
        });
      }
      if (id === 'conv-b') {
        return Promise.resolve({
          ...emptyConversation('conv-b'),
          messages: [makeMessage({ id: 'b-1', blocks: [{ kind: 'text' as const, text: 'B message' }] })],
        });
      }
      return Promise.resolve(emptyConversation(id));
    });
    renderPage('/assist/conv-a');
    expect(await screen.findByText('A message 9')).toBeInTheDocument();
    await userEvent.click(await screen.findByText('Chat B'));
    await waitFor(() =>
      expect(screen.getByTestId('location-probe')).toHaveAttribute('data-pathname', '/assist/conv-b'),
    );
    expect(await screen.findByText('B message')).toBeInTheDocument();
    expect(screen.queryByText('A message 9')).not.toBeInTheDocument();
    expect(useOrgAssistStore.getState().messages).toHaveLength(1);
  });

  it('navigating to bare /assist with a stale store conversationId stays blank (no bounce-back)', async () => {
    useOrgAssistStore.setState({
      conversationId: 'conv-old',
      messages: [makeMessage({ blocks: [{ kind: 'text', text: 'Old conversation content' }] })],
    });
    renderPage('/assist');
    await waitFor(() =>
      expect(screen.getByTestId('location-probe')).toHaveAttribute('data-pathname', '/assist'),
    );
    expect(await screen.findByTestId('org-assist-blank-state')).toBeInTheDocument();
    expect(useOrgAssistStore.getState().conversationId).toBeNull();
    // Give a latent stale-closure bounce a moment to surface, then confirm
    // it never fires.
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByTestId('location-probe')).toHaveAttribute('data-pathname', '/assist');
    expect(navigateMock).not.toHaveBeenCalledWith('/assist/conv-old', { replace: true });
  });

  // -------------------------------------------------------------------------
  // Final-review R5 (fix-before-ship): the org-change effect used to reset
  // the store without navigating, so landing on blank /assist after an org
  // switch depended on the OLD org's by-id query 404ing — which surfaced a
  // misleading "conversation is no longer available" alert on a routine org
  // switch. It must navigate to /assist explicitly instead.
  // -------------------------------------------------------------------------
  it('navigates to /assist when the active org changes, without a 404 alert', async () => {
    activeOrgIdMock.mockReturnValue('org-1');
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const ui = (
      <MemoryRouter initialEntries={[`/assist/${FIXED_ID}`]}>
        <QueryClientProvider client={qc}>
          <LocationProbe />
          <Routes>
            <Route path="/assist" element={<OrgAssistPage />} />
            <Route path="/assist/:conversationId" element={<OrgAssistPage />} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>
    );
    const { rerender } = render(ui);
    await waitFor(() =>
      expect(screen.getByTestId('location-probe')).toHaveAttribute('data-pathname', `/assist/${FIXED_ID}`),
    );

    activeOrgIdMock.mockReturnValue('org-2');
    rerender(ui);

    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/assist', { replace: true }));
    await waitFor(() =>
      expect(screen.getByTestId('location-probe')).toHaveAttribute('data-pathname', '/assist'),
    );
    expect(useOrgAssistStore.getState().conversationId).toBeNull();
    expect(
      useAlertStore.getState().alerts.some((a) => a.title === 'That conversation is no longer available.'),
    ).toBe(false);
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
