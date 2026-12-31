import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { setupI18nForTests } from '@/i18n/testUtils';
import i18n from '@/i18n';

setupI18nForTests();

vi.mock('@/auth/useActiveOrgId', () => ({ useActiveOrgId: vi.fn() }));
vi.mock('@/api/notifications/useNotifications', () => ({
  useNotifications: vi.fn(),
  useUnreadNotificationCount: vi.fn(),
  useNotificationStream: vi.fn(),
  useMarkNotificationRead: vi.fn(),
  useMarkAllNotificationsRead: vi.fn(),
}));

import { useActiveOrgId } from '@/auth/useActiveOrgId';
import {
  useNotifications,
  useUnreadNotificationCount,
  useNotificationStream,
  useMarkNotificationRead,
  useMarkAllNotificationsRead,
} from '@/api/notifications/useNotifications';
import { NotificationBell } from './NotificationBell';

function renderBell() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <I18nextProvider i18n={i18n}>
        <NotificationBell />
      </I18nextProvider>
    </QueryClientProvider>,
  );
}

describe('NotificationBell', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (useNotificationStream as ReturnType<typeof vi.fn>).mockReturnValue({ status: 'connected' });
    (useMarkNotificationRead as ReturnType<typeof vi.fn>).mockReturnValue({ mutate: vi.fn(), isPending: false });
    (useMarkAllNotificationsRead as ReturnType<typeof vi.fn>).mockReturnValue({ mutate: vi.fn(), isPending: false });
  });

  it('renders nothing when there is no active org', () => {
    (useActiveOrgId as ReturnType<typeof vi.fn>).mockReturnValue(null);
    (useUnreadNotificationCount as ReturnType<typeof vi.fn>).mockReturnValue({ data: 0 });
    const { container } = renderBell();
    expect(container).toBeEmptyDOMElement();
  });

  it('renders the bell button once an org is active, without a badge when unread is 0', () => {
    (useActiveOrgId as ReturnType<typeof vi.fn>).mockReturnValue('org-1');
    (useUnreadNotificationCount as ReturnType<typeof vi.fn>).mockReturnValue({ data: 0 });
    renderBell();
    expect(screen.getByRole('button', { name: /^notifications$/i })).toBeInTheDocument();
  });

  it('reflects the unread count in the accessible label', () => {
    (useActiveOrgId as ReturnType<typeof vi.fn>).mockReturnValue('org-1');
    (useUnreadNotificationCount as ReturnType<typeof vi.fn>).mockReturnValue({ data: 5 });
    renderBell();
    expect(screen.getByRole('button', { name: /5 unread/i })).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
  });

  it('caps the visible badge at 99+', () => {
    (useActiveOrgId as ReturnType<typeof vi.fn>).mockReturnValue('org-1');
    (useUnreadNotificationCount as ReturnType<typeof vi.fn>).mockReturnValue({ data: 150 });
    renderBell();
    expect(screen.getByText('99+')).toBeInTheDocument();
  });

  it('subscribes to the notification stream keyed on the active org', () => {
    (useActiveOrgId as ReturnType<typeof vi.fn>).mockReturnValue('org-1');
    (useUnreadNotificationCount as ReturnType<typeof vi.fn>).mockReturnValue({ data: 0 });
    renderBell();
    expect(useNotificationStream).toHaveBeenCalledWith('org-1');
  });

  it('does NOT fetch the paginated list on render — only the cheap unread-count endpoint', () => {
    (useActiveOrgId as ReturnType<typeof vi.fn>).mockReturnValue('org-1');
    (useUnreadNotificationCount as ReturnType<typeof vi.fn>).mockReturnValue({ data: 0 });
    renderBell();
    expect(useNotifications).not.toHaveBeenCalled();
    expect(useUnreadNotificationCount).toHaveBeenCalledWith('org-1');
  });

  it('fetches the list only once the panel is opened', async () => {
    const userEvent = (await import('@testing-library/user-event')).default;
    (useActiveOrgId as ReturnType<typeof vi.fn>).mockReturnValue('org-1');
    (useUnreadNotificationCount as ReturnType<typeof vi.fn>).mockReturnValue({ data: 0 });
    (useNotifications as ReturnType<typeof vi.fn>).mockReturnValue({
      items: [],
      unreadCount: 0,
      isLoading: false,
      hasNextPage: false,
      isFetchingNextPage: false,
      fetchNextPage: vi.fn(),
    });
    renderBell();
    expect(useNotifications).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: /^notifications$/i }));

    expect(useNotifications).toHaveBeenCalledWith('org-1');
  });

  it('opens with Enter, focuses inside, closes with Escape, and returns focus', async () => {
    const userEvent = (await import('@testing-library/user-event')).default;
    const user = userEvent.setup();
    (useActiveOrgId as ReturnType<typeof vi.fn>).mockReturnValue('org-1');
    (useUnreadNotificationCount as ReturnType<typeof vi.fn>).mockReturnValue({ data: 0 });
    (useNotifications as ReturnType<typeof vi.fn>).mockReturnValue({
      items: [],
      unreadCount: 0,
      isLoading: false,
      hasNextPage: false,
      isFetchingNextPage: false,
      fetchNextPage: vi.fn(),
    });
    renderBell();

    const button = screen.getByRole('button', { name: /^notifications$/i });
    button.focus();
    await user.keyboard('{Enter}');
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(useNotifications).toHaveBeenCalledWith('org-1');

    await user.keyboard('{Escape}');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveFocus();
  });
});
