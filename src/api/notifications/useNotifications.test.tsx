import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAlertStore } from '@/stores/alertStore';
import { client } from '@/api/client';

// Capture the onEvent callback + enabled flag passed to useAuthenticatedSSE so
// tests can simulate incoming SSE frames — mirrors useEventLogStream.test.tsx's
// established mocking pattern for this shared hook.
type OnEventFn = (name: string, data: string) => void;

let capturedOnEvent: OnEventFn | null = null;
let capturedEnabled: boolean | undefined;

vi.mock('@/api/sse/useAuthenticatedSSE', () => ({
  useAuthenticatedSSE: vi.fn(({ onEvent, enabled }: { onEvent: OnEventFn; enabled?: boolean }) => {
    capturedOnEvent = onEvent;
    capturedEnabled = enabled;
    return { status: 'connected' };
  }),
}));

vi.mock('@/api/client', () => ({
  client: { get: vi.fn() },
}));

import { useNotificationStream, useUnreadNotificationCount, notificationsQueryKey, unreadCountQueryKey } from './useNotifications';

function makeWrapper(qc: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  };
}

function notificationCreatedFrame(overrides: Record<string, unknown> = {}) {
  return {
    type: 'notification.created',
    notification: {
      notificationId: 'n-1',
      organizationId: 'org-1',
      userId: 'user-1',
      type: 'CREDIT_THRESHOLD',
      title: 'Flux credits below 20%',
      body: 'Your organization has used 82% of its monthly allotment.',
      data: {},
      readAt: null,
      createdAt: new Date().toISOString(),
      ...overrides,
    },
  };
}

describe('useNotificationStream', () => {
  beforeEach(() => {
    capturedOnEvent = null;
    capturedEnabled = undefined;
    useAlertStore.setState({ alerts: [] });
    vi.clearAllMocks();
  });

  it('is disabled when orgId is undefined', () => {
    const qc = new QueryClient();
    renderHook(() => useNotificationStream(undefined), { wrapper: makeWrapper(qc) });
    expect(capturedEnabled).toBe(false);
  });

  it('is enabled once an orgId is present', () => {
    const qc = new QueryClient();
    renderHook(() => useNotificationStream('org-1'), { wrapper: makeWrapper(qc) });
    expect(capturedEnabled).toBe(true);
  });

  it('invalidates the notifications + unread-count queries on a notification.created frame', () => {
    const qc = new QueryClient();
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');
    renderHook(() => useNotificationStream('org-1'), { wrapper: makeWrapper(qc) });

    act(() => {
      capturedOnEvent!('notification.created', JSON.stringify(notificationCreatedFrame()));
    });

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: notificationsQueryKey('org-1') });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: unreadCountQueryKey('org-1') });
  });

  it('pushes an alertStore toast carrying the notification title + body', () => {
    const qc = new QueryClient();
    renderHook(() => useNotificationStream('org-1'), { wrapper: makeWrapper(qc) });

    act(() => {
      capturedOnEvent!(
        'notification.created',
        JSON.stringify(notificationCreatedFrame({ title: 'Flux credits below 20%', body: 'body text' })),
      );
    });

    const alerts = useAlertStore.getState().alerts;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.title).toBe('Flux credits below 20%');
    expect(alerts[0]?.description).toBe('body text');
  });

  it('drops a malformed frame without throwing and without invalidating', () => {
    const qc = new QueryClient();
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');
    renderHook(() => useNotificationStream('org-1'), { wrapper: makeWrapper(qc) });

    expect(() => {
      act(() => {
        capturedOnEvent!('message', 'NOT_VALID_JSON{{{{');
      });
    }).not.toThrow();
    expect(invalidateSpy).not.toHaveBeenCalled();
  });

  it('ignores a frame with an unrecognized type', () => {
    const qc = new QueryClient();
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');
    renderHook(() => useNotificationStream('org-1'), { wrapper: makeWrapper(qc) });

    act(() => {
      capturedOnEvent!('message', JSON.stringify({ type: 'something.else' }));
    });

    expect(invalidateSpy).not.toHaveBeenCalled();
    expect(useAlertStore.getState().alerts).toHaveLength(0);
  });

  it('ignores an empty heartbeat-shaped frame', () => {
    const qc = new QueryClient();
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');
    renderHook(() => useNotificationStream('org-1'), { wrapper: makeWrapper(qc) });

    act(() => {
      capturedOnEvent!('message', '');
    });

    expect(invalidateSpy).not.toHaveBeenCalled();
  });
});

/**
 * ADR 2026-08-02 (P1): svc now fans `notification.created` out over Redis
 * pub/sub, which is fire-and-forget — a frame published while this browser's
 * stream was reconnecting is gone. `queryClient.ts` disables
 * `refetchOnWindowFocus` globally and the SSE handler is otherwise the ONLY
 * invalidator, so without an interval the badge stays stale until a hard
 * remount.
 */
describe('useUnreadNotificationCount — poll backstop', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (client.get as ReturnType<typeof vi.fn>).mockResolvedValue({ data: { count: 3 } });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function freshClient() {
    return new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } });
  }

  it('refetches the unread count on the poll interval without any SSE frame', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const qc = freshClient();
    renderHook(() => useUnreadNotificationCount('org-1'), { wrapper: makeWrapper(qc) });

    await vi.advanceTimersByTimeAsync(0);
    expect(client.get).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(client.get).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(client.get).toHaveBeenCalledTimes(3);
  });

  it('does NOT refetch before the interval elapses', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const qc = freshClient();
    renderHook(() => useUnreadNotificationCount('org-1'), { wrapper: makeWrapper(qc) });

    await vi.advanceTimersByTimeAsync(0);
    expect(client.get).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(30_000);
    expect(client.get).toHaveBeenCalledTimes(1);
  });

  it('does not poll when there is no active org', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const qc = freshClient();
    renderHook(() => useUnreadNotificationCount(undefined), { wrapper: makeWrapper(qc) });

    await vi.advanceTimersByTimeAsync(120_000);
    expect(client.get).not.toHaveBeenCalled();
  });
});
