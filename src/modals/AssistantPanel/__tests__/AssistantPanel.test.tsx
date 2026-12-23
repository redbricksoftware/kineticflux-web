import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AssistantPanel } from '../index';
import { useAssistantStore } from '@/stores/assistantStore';
import { AssistMessageRoleENUM, type AssistMessageDTO } from '@/api/assist/types';

const fetchConversationMock = vi.fn();

// Mock the assist API to avoid real HTTP. fetchConversation is hit by
// useAssistConversation on mount.
vi.mock('@/api/assist', () => ({
  fetchConversation: (...args: unknown[]) => fetchConversationMock(...args),
  postReset: vi.fn().mockResolvedValue({ id: 'c-1', messages: [] }),
  postGreet: vi.fn().mockResolvedValue({
    id: 'm-greet',
    conversationId: 'c-1',
    organizationId: 'org-1',
    role: 'ASSISTANT',
    blocks: [{ kind: 'text', text: 'Hi!' }],
    inputTokens: null,
    outputTokens: null,
    costUsd: null,
    modelId: null,
    createdAt: '',
  }),
}));

function emptyConversation() {
  return {
    id: 'c-1',
    organizationId: 'org-1',
    flowId: 'flow-1',
    createdByUserId: 'u-1',
    greeted: false,
    archived: false,
    createdAt: '',
    updatedAt: '',
    messages: [],
  };
}

// useActiveOrgId is hard to wire via auth-store state in jsdom (jwt decode +
// pathname matching). The test cares about layout-mode-driven rendering, not
// about org resolution — so stub the hook directly.
vi.mock('@/auth/useActiveOrgId', () => ({
  useActiveOrgId: () => 'org-1',
}));

// Stub the SSE hook — its consume() calls fetchEventSource which would error
// in tests. We don't exercise it from this file.
//
// The stub MUST clear `streaming` the way the real `abort()` does
// (useAssistStream.ts: `abortRef.current?.abort(); setStreaming(null)`).
// useAssistConversation now refuses to apply server data while a stream is in
// flight (BUG-QA-1/A2), so a stub that leaves `streaming` set would make the
// Stop → refetch → render-persisted-block path below fail for a reason that
// cannot happen in the app.
const abortMock = vi.fn(() => {
  useAssistantStore.getState().setStreaming(null);
});
vi.mock('../hooks/useAssistStream', () => ({
  useAssistStream: () => ({ sendUserText: vi.fn(), submitForm: vi.fn(), abort: abortMock }),
}));

// Stub the PipelinePane — it opens xyflow + SSE which is exercised by its
// own unit tests. Here we only care that the fullscreen shell renders it.
vi.mock('../PipelinePane/PipelinePane', () => ({
  PipelinePane: () => <div data-testid="pipeline-pane-mock">pipeline pane</div>,
}));

function renderPanel() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <MemoryRouter initialEntries={['/flows/flow-1']}>
      <QueryClientProvider client={qc}>
        <Routes>
          <Route path="/flows/:id" element={<AssistantPanel canvasDirty={false} />} />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe('AssistantPanel', () => {
  beforeEach(() => {
    fetchConversationMock.mockReset();
    fetchConversationMock.mockResolvedValue(emptyConversation());
    abortMock.mockReset();
    useAssistantStore.setState({
      flowId: 'flow-1',
      layoutMode: 'closed',
      conversationId: null,
      messages: [],
      streaming: null,
      totalCostUsd: 0,
    });
  });

  it('renders nothing when layoutMode is closed', () => {
    const { container } = renderPanel();
    expect(container).toBeEmptyDOMElement();
  });

  it('renders the panel shell when layoutMode is panel', async () => {
    useAssistantStore.setState({ layoutMode: 'panel' });
    renderPanel();
    expect(await screen.findByText(/^Assist$/)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/ask assist/i)).toBeInTheDocument();
  });

  it('renders the fullscreen shell with the pipeline pane when layoutMode is fullscreen', async () => {
    useAssistantStore.setState({ layoutMode: 'fullscreen' });
    renderPanel();
    expect(await screen.findByTestId('pipeline-pane-mock')).toBeInTheDocument();
  });

  it('preserves messages and conversationId across panel ↔ fullscreen toggle (bug #23 regression)', async () => {
    // Pre-fix: toggling layoutMode swapped between PanelShell and
    // FullscreenShell — full unmount/remount of ConversationThread. On
    // remount, useAssistConversation's effect re-fired with the stale
    // initial-GET payload from React Query (staleTime: Infinity) and called
    // setConversation(id, []) — clobbering any SSE-built messages in the
    // store. The user-visible symptom was a blank panel after toggling.
    //
    // Post-fix: a single mount-stable AssistantPanelInner stays mounted
    // across mode changes; only the outer container classes change. The
    // conversation loader runs once at mount and never re-fires on toggle.
    const liveMessages: AssistMessageDTO[] = [
      {
        id: 'm-user-1',
        conversationId: 'c-1',
        organizationId: 'org-1',
        role: AssistMessageRoleENUM.USER,
        blocks: [{ kind: 'text', text: 'hello from the SSE stream' }],
        inputTokens: null,
        outputTokens: null,
        cacheCreationTokens: null,
        cacheReadTokens: null,
        costUsd: null,
        modelId: null,
        createdAt: '2026-05-19T00:00:00.000Z',
      },
    ];

    useAssistantStore.setState({ layoutMode: 'panel' });
    renderPanel();

    // Wait for the initial GET /assist/conversation to resolve — its
    // useEffect calls setConversation('c-1', []) when q.data lands. We need
    // to be PAST that point before we simulate the SSE-built messages,
    // otherwise the loader will clobber them mid-test.
    await waitFor(() =>
      expect(useAssistantStore.getState().conversationId).toBe('c-1'),
    );

    // Simulate the post-greet SSE turn that landed in the store after the
    // initial GET /assist/conversation returned empty.
    await act(async () => {
      useAssistantStore.setState({ messages: liveMessages });
    });

    expect(await screen.findByText('hello from the SSE stream')).toBeInTheDocument();

    // User clicks the Fullscreen toggle — pre-fix this unmounted
    // ConversationThread.
    await act(async () => {
      useAssistantStore.setState({ layoutMode: 'fullscreen' });
    });

    // Store state must still hold the SSE-built messages.
    expect(useAssistantStore.getState().messages).toEqual(liveMessages);
    expect(useAssistantStore.getState().conversationId).toBe('c-1');
    // And the thread must still render them — proves the inner subtree was
    // preserved across the toggle (not remounted).
    expect(screen.getByText('hello from the SSE stream')).toBeInTheDocument();

    // Toggle back to panel — same invariant.
    await act(async () => {
      useAssistantStore.setState({ layoutMode: 'panel' });
    });
    expect(useAssistantStore.getState().messages).toEqual(liveMessages);
    expect(screen.getByText('hello from the SSE stream')).toBeInTheDocument();
  });

  it('Stop surfaces server-persisted form-prompt without a hard refresh (bug #18)', async () => {
    // Initial GET returns empty (no prior assistant messages).
    fetchConversationMock.mockResolvedValueOnce(emptyConversation());
    // Refetch (triggered by Stop) returns the same conversation with a
    // form-prompt block — simulating the server having persisted the block
    // via persistWorkingFlow before the SSE was aborted.
    fetchConversationMock.mockResolvedValueOnce({
      ...emptyConversation(),
      messages: [
        {
          id: 'm-asst-1',
          conversationId: 'c-1',
          organizationId: 'org-1',
          role: AssistMessageRoleENUM.ASSISTANT,
          blocks: [
            {
              kind: 'form-prompt',
              callId: 'cf-1',
              form: {
                title: 'Slack credentials',
                description: 'Paste your bot token to continue.',
                fields: [
                  {
                    name: 'botToken',
                    label: 'Bot token',
                    kind: 'secret',
                    required: true,
                  },
                ],
              },
            },
          ],
          inputTokens: null,
          outputTokens: null,
          cacheCreationTokens: null,
          cacheReadTokens: null,
          costUsd: null,
          modelId: null,
          createdAt: '2026-05-20T00:00:00.000Z',
        },
      ],
    });

    useAssistantStore.setState({
      layoutMode: 'panel',
      streaming: { messageId: 'm-inflight', pendingFormCallId: null },
    });
    renderPanel();

    // Stop button rendered because streaming is non-null with no pending form.
    const stopBtn = await screen.findByRole('button', { name: /stop the assistant/i });

    await userEvent.click(stopBtn);

    // abort() on useAssistStream was called.
    expect(abortMock).toHaveBeenCalledOnce();

    // Refetch was triggered → fetchConversation called a second time.
    await waitFor(() => expect(fetchConversationMock).toHaveBeenCalledTimes(2));

    // The form title from the persisted block lands in the rendered output.
    expect(await screen.findByText('Slack credentials')).toBeInTheDocument();
  });
});
