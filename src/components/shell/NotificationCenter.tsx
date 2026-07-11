import { useTranslation } from 'react-i18next';
import { CheckCheck } from 'lucide-react';
import type { NotificationDTO } from '@kineticflux/shared-dto/notification/notification.dto';
import { NotificationTypeENUM } from '@kineticflux/shared-dto/enums/notificationType.enum';
import {
  useNotifications,
  useMarkNotificationRead,
  useMarkAllNotificationsRead,
} from '@/api/notifications/useNotifications';
import { Badge } from '@/components/ui';
import { formatRelativeTime } from '@/lib/format/relativeTime';
import { cn } from '@/lib/utils';

const TYPE_BADGE_COLOR: Record<NotificationTypeENUM, 'amber' | 'red' | 'blue'> = {
  [NotificationTypeENUM.CREDIT_THRESHOLD]: 'amber',
  [NotificationTypeENUM.CREDIT_CUTOFF]: 'red',
  [NotificationTypeENUM.CREDIT_OVERAGE]: 'red',
  [NotificationTypeENUM.TIER_RATE_CHANGE]: 'blue',
};

interface NotificationRowProps {
  notification: NotificationDTO;
  onMarkRead: (notificationId: string) => void;
}

function NotificationRow({ notification, onMarkRead }: NotificationRowProps) {
  // formatRelativeTime's <60s branch resolves `time.justNow` against
  // whatever namespace `t` is bound to. AgentCard.tsx's multi-namespace hook
  // call (requesting this namespace plus 'common' as a fallback) does NOT
  // reliably cross-namespace-resolve a plain `t('time.justNow')` call in
  // this i18next version — verified empirically, not assumed (getFixedT's
  // `scopeNs` only feeds `keyPrefix`-selector resolution, not the general
  // translate() lookup). Carrying `time.justNow` directly in
  // `notifications.json` (the `canvas.json` self-contained pattern) is the
  // fix that's actually guaranteed to resolve. Review finding.
  const { t } = useTranslation('notifications');
  const unread = notification.readAt === null;

  return (
    <button
      type="button"
      onClick={() => onMarkRead(notification.notificationId)}
      className={cn(
        'flex w-full items-start gap-2 px-3 py-2.5 text-left',
        unread
          ? 'bg-blue-50/60 hover:bg-blue-50 dark:bg-blue-950/20 dark:hover:bg-blue-950/30'
          : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/50',
      )}
    >
      <span
        aria-hidden="true"
        className={cn('mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full', unread ? 'bg-blue-600' : 'bg-transparent')}
      />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-xs font-medium text-zinc-950 dark:text-white">{notification.title}</span>
          <Badge color={TYPE_BADGE_COLOR[notification.type]} className="shrink-0">
            {t(`type.${notification.type}`)}
          </Badge>
        </span>
        <span className="mt-0.5 block text-xs text-zinc-500 dark:text-zinc-400">{notification.body}</span>
        <span className="mt-1 block text-[10px] text-zinc-400 dark:text-zinc-500">
          {formatRelativeTime(notification.createdAt, t)}
        </span>
      </span>
    </button>
  );
}

export function NotificationCenter({ orgId }: { orgId: string }) {
  const { t } = useTranslation('notifications');
  const { items, unreadCount, isLoading, hasNextPage, isFetchingNextPage, fetchNextPage } = useNotifications(orgId);
  const markRead = useMarkNotificationRead(orgId);
  const markAllRead = useMarkAllNotificationsRead(orgId);

  return (
    <div className="flex max-h-96 w-80 flex-col">
      <div className="flex items-center justify-between border-b border-zinc-950/10 px-3 py-2 dark:border-white/10">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-zinc-950 dark:text-white">{t('center.title')}</span>
          {unreadCount > 0 && (
            <span
              data-testid="notification-unread-badge"
              className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-none text-white"
            >
              {unreadCount}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => markAllRead.mutate()}
          disabled={unreadCount === 0 || markAllRead.isPending}
          className="flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-500 disabled:cursor-not-allowed disabled:opacity-40 dark:text-blue-400"
        >
          <CheckCheck size={12} aria-hidden="true" />
          {t('center.markAllRead')}
        </button>
      </div>

      <ul aria-label={t('center.title')} className="min-h-0 flex-1 divide-y divide-zinc-950/5 overflow-y-auto dark:divide-white/5">
        {isLoading && (
          <li className="px-3 py-4 text-center text-xs text-zinc-500 dark:text-zinc-400">{t('center.loading')}</li>
        )}
        {!isLoading && items.length === 0 && (
          <li className="px-3 py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">{t('center.empty')}</li>
        )}
        {items.map((n) => (
          <li key={n.notificationId}>
            <NotificationRow notification={n} onMarkRead={(id) => markRead.mutate(id)} />
          </li>
        ))}
      </ul>

      {hasNextPage && (
        <button
          type="button"
          onClick={() => fetchNextPage()}
          disabled={isFetchingNextPage}
          className="border-t border-zinc-950/10 px-3 py-2 text-xs font-medium text-blue-600 hover:text-blue-500 disabled:opacity-50 dark:border-white/10 dark:text-blue-400"
        >
          {isFetchingNextPage ? t('center.loadingMore') : t('center.loadMore')}
        </button>
      )}
    </div>
  );
}
