import { useCallback } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { useAlertStore } from '@/stores/alertStore';
import { useAuthenticatedSSE } from '@/api/sse/useAuthenticatedSSE';
import type { NotificationDTO, NotificationListDTO } from '@kineticflux/shared-dto/notification/notification.dto';

export function notificationsQueryKey(orgId: string) {
  return ['org', orgId, 'notifications'] as const;
}

export function unreadCountQueryKey(orgId: string) {
  return ['org', orgId, 'notifications', 'unread-count'] as const;
}

/**
 * Poll backstop for the bell (ADR 2026-08-02, P1).
 *
 * svc fans `notification.created` out over Redis pub/sub so the pod holding
 * this user's stream gets it regardless of which pod created the row — but
 * pub/sub is fire-and-forget, so a frame published while this browser's stream
 * was reconnecting is simply gone. `queryClient.ts` sets
 * `refetchOnWindowFocus: false` globally and the SSE handler is otherwise the
 * ONLY thing that invalidates these queries, so without this interval a dropped
 * frame left the badge stale until a hard remount.
 *
 * 60s because the only producer today is the token-svc billing bridge —
 * credit-threshold notices, where a minute of latency is immaterial and the
 * request is a single indexed COUNT. `refetchIntervalInBackground` is left off,
 * so a hidden tab does not poll.
 */
const NOTIFICATION_POLL_INTERVAL_MS = 60_000;

function useNotificationsList(orgId: string | undefined) {
  return useInfiniteQuery({
    queryKey: notificationsQueryKey(orgId ?? ''),
    enabled: Boolean(orgId),
    // Mounted only while the notification panel is open, so this polls exactly
    // as long as someone is looking at the list.
    refetchInterval: NOTIFICATION_POLL_INTERVAL_MS,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const res = await client.get<NotificationListDTO>(`/organizations/${orgId}/notifications`, {
        params: { cursor: pageParam ?? undefined },
      });
      return res.data;
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

/**
 * The dedicated cheap count endpoint. Exported separately from
 * `useNotifications` so callers that only need the badge number — namely
 * `NotificationBell`, which is always-mounted shell chrome — don't pay for
 * the paginated list query on every page load.
 */
export function useUnreadNotificationCount(orgId: string | undefined) {
  return useQuery({
    queryKey: unreadCountQueryKey(orgId ?? ''),
    enabled: Boolean(orgId),
    // The bell is always-mounted shell chrome, so this is the poll that
    // actually backstops a dropped SSE frame — see NOTIFICATION_POLL_INTERVAL_MS.
    refetchInterval: NOTIFICATION_POLL_INTERVAL_MS,
    queryFn: async () =>
      (await client.get<{ count: number }>(`/organizations/${orgId}/notifications/unread-count`)).data.count,
  });
}

/**
 * List + unread count for the notification center panel. Deliberately NOT
 * used by `NotificationBell` — the bell only needs the badge number and
 * should never pay for the paginated list query just to render on every
 * page load (review finding); it calls `useUnreadNotificationCount`
 * directly instead. `NotificationCenter` only mounts once the panel opens,
 * so this hook's list query is fetched on-demand.
 */
export function useNotifications(orgId: string | undefined) {
  const list = useNotificationsList(orgId);
  const unread = useUnreadNotificationCount(orgId);
  const items: NotificationDTO[] = list.data?.pages.flatMap((p) => p.items) ?? [];

  return {
    items,
    unreadCount: unread.data ?? 0,
    isLoading: list.isLoading || unread.isLoading,
    hasNextPage: Boolean(list.hasNextPage),
    isFetchingNextPage: list.isFetchingNextPage,
    fetchNextPage: list.fetchNextPage,
  };
}

export function useMarkNotificationRead(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (notificationId: string) =>
      (await client.patch<NotificationDTO>(`/organizations/${orgId}/notifications/${notificationId}/read`)).data,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: notificationsQueryKey(orgId) });
      void qc.invalidateQueries({ queryKey: unreadCountQueryKey(orgId) });
    },
  });
}

export function useMarkAllNotificationsRead(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      (await client.patch<{ updated: number }>(`/organizations/${orgId}/notifications/read-all`)).data,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: notificationsQueryKey(orgId) });
      void qc.invalidateQueries({ queryKey: unreadCountQueryKey(orgId) });
    },
  });
}

// The notification stream is served directly by svc's own `@Sse('stream')`
// route (svc/src/notifications-center/controllers/notification.controller.ts)
// — unlike run events, it is NOT proxied through the dedicated sse-gateway
// service (that gateway only fans out `kf:run:<runId>` channels). Base URL is
// therefore VITE_API_BASE_URL, mirroring useEventLogStream's convention for
// svc's other in-process @Sse endpoint, not useRunEvents' sseBase fallback.
const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

interface NotificationCreatedFrame {
  type: 'notification.created';
  notification: NotificationDTO;
}

function isNotificationCreatedFrame(v: unknown): v is NotificationCreatedFrame {
  return (
    v !== null &&
    typeof v === 'object' &&
    (v as { type?: unknown }).type === 'notification.created' &&
    typeof (v as { notification?: unknown }).notification === 'object'
  );
}

/**
 * Live bell updates. Mount exactly ONCE — in `NotificationBell`, the
 * always-mounted shell chrome — so only one SSE connection is ever open;
 * `NotificationCenter` reads the same invalidated react-query cache instead
 * of opening its own stream.
 *
 * Re-keyed on `orgId` per the workspace SSE-hook convention ("SSE hooks must
 * re-key on entity status"): this is a long-lived per-user stream (svc sends
 * a 30s heartbeat), so the entity that gates enabled/reconnect here is the
 * active org, not a finite run's terminal status.
 */
export function useNotificationStream(orgId: string | undefined) {
  const qc = useQueryClient();
  const push = useAlertStore((s) => s.push);

  const onEvent = useCallback(
    (_eventName: string, data: string) => {
      if (!orgId || !data) return;
      let frame: unknown;
      try {
        frame = JSON.parse(data);
      } catch {
        return;
      }
      if (!isNotificationCreatedFrame(frame)) return;

      void qc.invalidateQueries({ queryKey: notificationsQueryKey(orgId) });
      void qc.invalidateQueries({ queryKey: unreadCountQueryKey(orgId) });

      // Every NotificationTypeENUM value today is a credit/billing event —
      // surface it as an immediate toast (in addition to the persisted
      // in-app feed above) so the recipient doesn't have to open the bell
      // to notice a threshold/cutoff/overage or a tier rate change.
      push({
        variant: 'info',
        title: frame.notification.title,
        description: frame.notification.body,
      });
    },
    [orgId, qc, push],
  );

  const base = API_BASE ? API_BASE.replace(/\/$/, '') : window.location.origin;
  const url = orgId ? new URL(`/organizations/${orgId}/notifications/stream`, base).toString() : '';

  return useAuthenticatedSSE({
    url,
    onEvent,
    enabled: Boolean(orgId),
    dependencyKey: orgId,
  });
}
