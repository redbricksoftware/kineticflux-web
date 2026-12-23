import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HistoryPane, groupByRecency } from './HistoryPane';
import { useOrgAssistStore } from '@/stores/orgAssistStore';
import { useAlertStore } from '@/stores/alertStore';
import type { AssistConversationSummaryDTO } from '@/api/assist/types';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

// Spy on navigation while ALSO delegating to the REAL useNavigate — see the
// matching comment in OrgAssistPage.test.tsx for why a no-op spy alone hid a
// real navigation-loop regression.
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

const fetchOrgConversationsMock = vi.fn();
const deleteOrgConversationMock = vi.fn();

vi.mock('@/api/orgAssist', () => ({
  fetchOrgConversations: (...args: unknown[]) => fetchOrgConversationsMock(...args),
  deleteOrgConversation: (...args: unknown[]) => deleteOrgConversationMock(...args),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function conv(overrides: Partial<AssistConversationSummaryDTO> = {}): AssistConversationSummaryDTO {
  return {
    id: 'conv-1',
    title: 'Some conversation',
    updatedAt: '2026-07-04T12:00:00.000Z',
    ...overrides,
  };
}

function renderPane(activeConversationId: string | null = null) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={qc}>
        <HistoryPane orgId="org-1" activeConversationId={activeConversationId} />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

/** Builds a local Date so groupByRecency's local getFullYear/getMonth/getDate
 * bucketing is exercised the same way regardless of the machine's timezone —
 * the ISO round-trip below preserves the local-calendar-day intent. */
function localIso(y: number, m: number, d: number, h = 12, min = 0): string {
  return new Date(y, m, d, h, min).toISOString();
}

// ---------------------------------------------------------------------------
// groupByRecency (pure function)
// ---------------------------------------------------------------------------

describe('groupByRecency', () => {
  const NOW = new Date(2026, 6, 4, 15, 0); // Sat 2026-07-04, 3pm local

  it('buckets an item updated earlier today into "today"', () => {
    const items = [conv({ id: 'a', updatedAt: localIso(2026, 6, 4, 1, 0) })];
    expect(groupByRecency(items, NOW).today.map((i) => i.id)).toEqual(['a']);
  });

  it('buckets an item at the start-of-today boundary into "today"', () => {
    const items = [conv({ id: 'a', updatedAt: localIso(2026, 6, 4, 0, 0) })];
    expect(groupByRecency(items, NOW).today.map((i) => i.id)).toEqual(['a']);
  });

  it('buckets an item from just before midnight yesterday into "yesterday"', () => {
    const items = [conv({ id: 'a', updatedAt: localIso(2026, 6, 3, 23, 59) })];
    expect(groupByRecency(items, NOW).yesterday.map((i) => i.id)).toEqual(['a']);
  });

  it('buckets an item at the start-of-yesterday boundary into "yesterday"', () => {
    const items = [conv({ id: 'a', updatedAt: localIso(2026, 6, 3, 0, 0) })];
    expect(groupByRecency(items, NOW).yesterday.map((i) => i.id)).toEqual(['a']);
  });

  it('buckets an item from 3 days ago into "previous7Days"', () => {
    const items = [conv({ id: 'a', updatedAt: localIso(2026, 6, 1, 12, 0) })];
    expect(groupByRecency(items, NOW).previous7Days.map((i) => i.id)).toEqual(['a']);
  });

  it('buckets an item exactly 7 days back (start-of-day) into "previous7Days", not "older"', () => {
    const items = [conv({ id: 'a', updatedAt: localIso(2026, 5, 27, 0, 0) })];
    expect(groupByRecency(items, NOW).previous7Days.map((i) => i.id)).toEqual(['a']);
  });

  it('buckets an item just before the 7-day boundary into "older"', () => {
    const items = [conv({ id: 'a', updatedAt: localIso(2026, 5, 26, 23, 59) })];
    expect(groupByRecency(items, NOW).older.map((i) => i.id)).toEqual(['a']);
  });

  it('buckets an item from a month ago into "older"', () => {
    const items = [conv({ id: 'a', updatedAt: localIso(2026, 5, 1, 12, 0) })];
    expect(groupByRecency(items, NOW).older.map((i) => i.id)).toEqual(['a']);
  });

  it('sorts multiple items across all four buckets independently', () => {
    const items = [
      conv({ id: 'today-1', updatedAt: localIso(2026, 6, 4, 9, 0) }),
      conv({ id: 'yest-1', updatedAt: localIso(2026, 6, 3, 9, 0) }),
      conv({ id: 'week-1', updatedAt: localIso(2026, 6, 1, 9, 0) }),
      conv({ id: 'old-1', updatedAt: localIso(2026, 5, 1, 9, 0) }),
    ];
    const groups = groupByRecency(items, NOW);
    expect(groups.today.map((i) => i.id)).toEqual(['today-1']);
    expect(groups.yesterday.map((i) => i.id)).toEqual(['yest-1']);
    expect(groups.previous7Days.map((i) => i.id)).toEqual(['week-1']);
    expect(groups.older.map((i) => i.id)).toEqual(['old-1']);
  });
});

// ---------------------------------------------------------------------------
// <HistoryPane />
// ---------------------------------------------------------------------------

describe('HistoryPane', () => {
  beforeEach(() => {
    navigateMock.mockReset();
    fetchOrgConversationsMock.mockReset();
    deleteOrgConversationMock.mockReset();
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

  it('renders the History heading and New chat button', async () => {
    renderPane();
    expect(await screen.findByTestId('org-assist-history-pane')).toBeInTheDocument();
    expect(screen.getByText('History')).toBeInTheDocument();
    expect(screen.getByTestId('org-assist-new-chat')).toBeInTheDocument();
  });

  it('shows the empty state when there are no conversations', async () => {
    renderPane();
    expect(await screen.findByText('No conversations yet.')).toBeInTheDocument();
  });

  it('renders grouped conversation titles', async () => {
    fetchOrgConversationsMock.mockResolvedValue({
      items: [
        conv({ id: 'c-today', title: 'Today chat', updatedAt: new Date().toISOString() }),
        conv({ id: 'c-old', title: 'Old chat', updatedAt: '2020-01-01T00:00:00.000Z' }),
      ],
      nextCursor: null,
    });
    renderPane();
    expect(await screen.findByText('Today chat')).toBeInTheDocument();
    expect(screen.getByText('Old chat')).toBeInTheDocument();
    expect(screen.getByText('Today')).toBeInTheDocument();
    expect(screen.getByText('Older')).toBeInTheDocument();
  });

  it('falls back to the untitled label when title is null', async () => {
    fetchOrgConversationsMock.mockResolvedValue({
      items: [conv({ id: 'c-1', title: null, updatedAt: new Date().toISOString() })],
      nextCursor: null,
    });
    renderPane();
    expect(await screen.findByText('Untitled conversation')).toBeInTheDocument();
  });

  it('marks the active conversation with aria-current', async () => {
    fetchOrgConversationsMock.mockResolvedValue({
      items: [
        conv({ id: 'c-active', title: 'Active chat', updatedAt: new Date().toISOString() }),
        conv({ id: 'c-other', title: 'Other chat', updatedAt: new Date().toISOString() }),
      ],
      nextCursor: null,
    });
    renderPane('c-active');
    const activeBtn = await screen.findByText('Active chat');
    expect(activeBtn).toHaveAttribute('aria-current', 'true');
    const otherBtn = screen.getByText('Other chat');
    expect(otherBtn).not.toHaveAttribute('aria-current');
  });

  it('navigating to a conversation calls navigate with its id', async () => {
    fetchOrgConversationsMock.mockResolvedValue({
      items: [conv({ id: 'c-1', title: 'Chat one', updatedAt: new Date().toISOString() })],
      nextCursor: null,
    });
    renderPane();
    await userEvent.click(await screen.findByText('Chat one'));
    expect(navigateMock).toHaveBeenCalledWith('/assist/c-1');
  });

  // Final-review R3 (IMPORTANT): clicking another conversation mid-turn left
  // the SSE stream mutating the store while a DIFFERENT conversation
  // displayed (a route-param change doesn't remount OrgAssistPage, so nothing
  // aborts the in-flight stream). Row navigation must lock while streaming,
  // consistent with the New chat button.
  it('disables conversation row navigation while streaming (no switching mid-turn)', async () => {
    fetchOrgConversationsMock.mockResolvedValue({
      items: [conv({ id: 'c-1', title: 'Chat one', updatedAt: new Date().toISOString() })],
      nextCursor: null,
    });
    useOrgAssistStore.setState({ streaming: { messageId: 'm-inflight', pendingFormCallId: null } });
    renderPane();
    const row = await screen.findByRole('button', { name: 'Chat one' });
    expect(row).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(row);
    expect(navigateMock).not.toHaveBeenCalled();
  });

  // Final-review R7 (micro-round): row navigation locked while streaming,
  // but the per-row delete kebab did not — deleting the ACTIVE conversation
  // mid-turn triggered resetConversation() + navigate('/assist') underneath
  // a live stream. Lock it the same way "New chat" is.
  it('disables the delete button while streaming (no deleting mid-turn)', async () => {
    fetchOrgConversationsMock.mockResolvedValue({
      items: [conv({ id: 'c-1', title: 'Chat one', updatedAt: new Date().toISOString() })],
      nextCursor: null,
    });
    useOrgAssistStore.setState({ streaming: { messageId: 'm-inflight', pendingFormCallId: null } });
    renderPane();
    const deleteBtn = await screen.findByRole('button', { name: 'Delete conversation' });
    expect(deleteBtn).toBeDisabled();
    await userEvent.click(deleteBtn);
    expect(deleteOrgConversationMock).not.toHaveBeenCalled();
  });

  it('New chat resets the store and navigates to /assist', async () => {
    useOrgAssistStore.setState({
      conversationId: 'conv-old',
      messages: [{ id: 'm-1' } as never],
    });
    renderPane();
    await userEvent.click(await screen.findByTestId('org-assist-new-chat'));
    expect(navigateMock).toHaveBeenCalledWith('/assist');
    expect(useOrgAssistStore.getState().conversationId).toBeNull();
    expect(useOrgAssistStore.getState().messages).toEqual([]);
  });

  it('disables New chat while streaming', async () => {
    useOrgAssistStore.setState({ streaming: { messageId: 'm-inflight', pendingFormCallId: null } });
    renderPane();
    expect(await screen.findByTestId('org-assist-new-chat')).toBeDisabled();
  });

  it('does not delete when the confirm dialog is dismissed', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    fetchOrgConversationsMock.mockResolvedValue({
      items: [conv({ id: 'c-1', title: 'Chat one', updatedAt: new Date().toISOString() })],
      nextCursor: null,
    });
    renderPane();
    await userEvent.click(await screen.findByRole('button', { name: 'Delete conversation' }));
    expect(deleteOrgConversationMock).not.toHaveBeenCalled();
  });

  it('delete confirm calls the mutation and invalidates the list', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    deleteOrgConversationMock.mockResolvedValue(undefined);
    fetchOrgConversationsMock.mockResolvedValue({
      items: [conv({ id: 'c-1', title: 'Chat one', updatedAt: new Date().toISOString() })],
      nextCursor: null,
    });
    renderPane();
    await userEvent.click(await screen.findByRole('button', { name: 'Delete conversation' }));
    await waitFor(() => expect(deleteOrgConversationMock).toHaveBeenCalledWith('org-1', 'c-1'));
    // The list re-fetches after invalidation (initial mount fetch + refetch post-delete).
    await waitFor(() => expect(fetchOrgConversationsMock.mock.calls.length).toBeGreaterThanOrEqual(2));
  });

  it('deleting the active conversation resets the store and navigates to /assist', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    deleteOrgConversationMock.mockResolvedValue(undefined);
    fetchOrgConversationsMock.mockResolvedValue({
      items: [conv({ id: 'c-active', title: 'Active chat', updatedAt: new Date().toISOString() })],
      nextCursor: null,
    });
    renderPane('c-active');
    await userEvent.click(await screen.findByRole('button', { name: 'Delete conversation' }));
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/assist'));
    expect(useOrgAssistStore.getState().conversationId).toBeNull();
  });

  it('deleting a non-active conversation does not navigate away', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    deleteOrgConversationMock.mockResolvedValue(undefined);
    fetchOrgConversationsMock.mockResolvedValue({
      items: [conv({ id: 'c-other', title: 'Other chat', updatedAt: new Date().toISOString() })],
      nextCursor: null,
    });
    renderPane('c-active-elsewhere');
    await userEvent.click(await screen.findByRole('button', { name: 'Delete conversation' }));
    await waitFor(() => expect(deleteOrgConversationMock).toHaveBeenCalled());
    expect(navigateMock).not.toHaveBeenCalledWith('/assist');
  });

  it('shows an error alert when delete fails', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    deleteOrgConversationMock.mockRejectedValue(new Error('boom'));
    fetchOrgConversationsMock.mockResolvedValue({
      items: [conv({ id: 'c-1', title: 'Chat one', updatedAt: new Date().toISOString() })],
      nextCursor: null,
    });
    renderPane();
    await userEvent.click(await screen.findByRole('button', { name: 'Delete conversation' }));
    await waitFor(() =>
      expect(
        useAlertStore
          .getState()
          .alerts.some((a) => a.variant === 'error' && a.title === 'Failed to delete the conversation. Please try again.'),
      ).toBe(true),
    );
  });

  it('says that the list could not be loaded, and loads it again (web-050-02)', async () => {
    fetchOrgConversationsMock.mockRejectedValueOnce(new Error('503')).mockResolvedValue({ items: [conv({ title: 'Page one' })], nextCursor: null });
    renderPane();
    expect(await screen.findByRole('alert')).toHaveTextContent("Your conversations couldn't be loaded.");
    expect(screen.queryByText('No conversations yet.')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Page one')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says that older conversations could not be loaded, and keeps the others (web-050-02)', async () => {
    fetchOrgConversationsMock.mockResolvedValueOnce({ items: [conv({ title: 'Page one' })], nextCursor: 'c2' }).mockRejectedValueOnce(new Error('503'));
    renderPane();
    await userEvent.click(await screen.findByText('Load more'));
    expect(await screen.findByRole('alert')).toHaveTextContent("The next conversations couldn't be loaded.");
    expect(screen.getByText('Page one')).toBeInTheDocument();
    expect(screen.getByText('Load more')).toBeEnabled();
  });

  it('fetches the next page when Load more is clicked', async () => {
    fetchOrgConversationsMock.mockImplementation((_orgId: string, cursor?: string) => {
      if (!cursor) {
        return Promise.resolve({
          items: [conv({ id: 'c-1', title: 'Page one', updatedAt: new Date().toISOString() })],
          nextCursor: 'cursor-2',
        });
      }
      return Promise.resolve({
        items: [conv({ id: 'c-2', title: 'Page two', updatedAt: new Date().toISOString() })],
        nextCursor: null,
      });
    });
    renderPane();
    await userEvent.click(await screen.findByText('Load more'));
    expect(await screen.findByText('Page two')).toBeInTheDocument();
    expect(fetchOrgConversationsMock).toHaveBeenLastCalledWith('org-1', 'cursor-2');
  });
});
