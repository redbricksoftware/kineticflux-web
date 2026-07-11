import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAlertStore } from '@/stores/alertStore';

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

import { useNotificationStream, notificationsQueryKey, unreadCountQueryKey } from './useNotifications';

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
