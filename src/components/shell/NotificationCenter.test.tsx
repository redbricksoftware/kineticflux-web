import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { setupI18nForTests } from '@/i18n/testUtils';
import i18n from '@/i18n';
import { NotificationTypeENUM } from '@kineticflux/shared-dto/enums/notificationType.enum';
import type { NotificationDTO } from '@kineticflux/shared-dto/notification/notification.dto';

setupI18nForTests();

vi.mock('@/api/notifications/useNotifications', () => ({
  useNotifications: vi.fn(),
  useMarkNotificationRead: vi.fn(),
  useMarkAllNotificationsRead: vi.fn(),
}));

import {
  useNotifications,
  useMarkNotificationRead,
  useMarkAllNotificationsRead,
} from '@/api/notifications/useNotifications';
import { NotificationCenter } from './NotificationCenter';

function renderCenter(orgId = 'org-1') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <I18nextProvider i18n={i18n}>
        <NotificationCenter orgId={orgId} />
      </I18nextProvider>
    </QueryClientProvider>,
  );
}

function makeNotification(overrides: Partial<NotificationDTO> = {}): NotificationDTO {
  return {
    notificationId: 'notif-1',
    organizationId: 'org-1',
    userId: 'user-1',
    type: NotificationTypeENUM.CREDIT_THRESHOLD,
    title: 'Flux credits below 20%',
    body: 'Your organization has used 82% of its monthly allotment.',
    data: {},
    readAt: null,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function mockUseNotifications(overrides: Partial<ReturnType<typeof useNotifications>> = {}) {
  (useNotifications as ReturnType<typeof vi.fn>).mockReturnValue({
    items: [],
    unreadCount: 0,
    isLoading: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
    ...overrides,
  });
}

describe('NotificationCenter', () => {
  const markReadMutate = vi.fn();
  const markAllReadMutate = vi.fn();

  beforeEach(() => {
    markReadMutate.mockClear();
    markAllReadMutate.mockClear();
    (useMarkNotificationRead as ReturnType<typeof vi.fn>).mockReturnValue({
      mutate: markReadMutate,
      isPending: false,
    });
    (useMarkAllNotificationsRead as ReturnType<typeof vi.fn>).mockReturnValue({
      mutate: markAllReadMutate,
      isPending: false,
    });
  });

  it('renders a list of notifications', () => {
    mockUseNotifications({
      items: [
        makeNotification({ notificationId: 'a', title: 'First alert' }),
        makeNotification({ notificationId: 'b', title: 'Second alert' }),
      ],
      unreadCount: 2,
    });
    renderCenter();
    expect(screen.getByText('First alert')).toBeInTheDocument();
    expect(screen.getByText('Second alert')).toBeInTheDocument();
  });

  it('shows an unread badge count', () => {
    mockUseNotifications({
      items: [makeNotification()],
      unreadCount: 3,
    });
    renderCenter();
    expect(screen.getByTestId('notification-unread-badge')).toHaveTextContent('3');
  });

  it('hides the unread badge when nothing is unread', () => {
    mockUseNotifications({
      items: [makeNotification({ readAt: new Date().toISOString() })],
      unreadCount: 0,
    });
    renderCenter();
    expect(screen.queryByTestId('notification-unread-badge')).not.toBeInTheDocument();
  });

  it('calls the mark-read mutation with the clicked notification id', () => {
    mockUseNotifications({
      items: [makeNotification({ notificationId: 'notif-42', title: 'Click me' })],
      unreadCount: 1,
    });
    renderCenter();
    fireEvent.click(screen.getByText('Click me'));
    expect(markReadMutate).toHaveBeenCalledWith('notif-42');
  });

  it('calls the mark-all-read mutation from the header action', () => {
    mockUseNotifications({
      items: [makeNotification()],
      unreadCount: 1,
    });
    renderCenter();
    fireEvent.click(screen.getByRole('button', { name: /mark all read/i }));
    expect(markAllReadMutate).toHaveBeenCalledTimes(1);
  });

  it('disables mark-all-read when there is nothing unread', () => {
    mockUseNotifications({
      items: [makeNotification({ readAt: new Date().toISOString() })],
      unreadCount: 0,
    });
    renderCenter();
    expect(screen.getByRole('button', { name: /mark all read/i })).toBeDisabled();
  });

  it('renders the empty state when there are no notifications', () => {
    mockUseNotifications();
    renderCenter();
    expect(screen.getByText(/all caught up/i)).toBeInTheDocument();
  });

  it('renders a real relative-time string, not the untranslated i18n key, for a fresh notification', () => {
    mockUseNotifications({
      items: [makeNotification({ createdAt: new Date().toISOString() })],
      unreadCount: 1,
    });
    renderCenter();
    // time.justNow ("just now") must resolve. NotificationCenter.tsx carries
    // this key self-contained in notifications.json (canvas.json's pattern)
    // precisely because a plain t('time.justNow') call does NOT reliably
    // cross-namespace-resolve into `common` in this i18next version — this
    // test guards against that regression, not a fallback that no longer exists.
    expect(screen.getByText('just now')).toBeInTheDocument();
    expect(screen.queryByText('time.justNow')).not.toBeInTheDocument();
  });

  it('renders a load-more control when another page is available', () => {
    const fetchNextPage = vi.fn();
    mockUseNotifications({
      items: [makeNotification()],
      unreadCount: 1,
      hasNextPage: true,
      fetchNextPage,
    });
    renderCenter();
    fireEvent.click(screen.getByRole('button', { name: /load more/i }));
    expect(fetchNextPage).toHaveBeenCalledTimes(1);
  });
});
