import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { Bell } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useUnreadNotificationCount, useNotificationStream } from '@/api/notifications/useNotifications';
import { NotificationCenter } from './NotificationCenter';

/**
 * A Popover, not a Menu (unlike UserMenu's Dropdown): the panel is a rich,
 * scrollable list with its own interactive rows and pagination, not a flat
 * set of `role="menuitem"` commands — Headless UI's Popover is the correct
 * ARIA-disclosure primitive for that shape of content.
 */
export function NotificationBell() {
  const { t } = useTranslation('notifications');
  const orgId = useActiveOrgId();
  // Count-only — NOT `useNotifications` (review finding): the bell is
  // always-mounted shell chrome, so calling the combined list+count hook
  // here fired the full paginated list query on every authenticated page
  // load for every org member, bypassing the dedicated cheap endpoint's
  // purpose. `NotificationCenter` mounts (and fetches the list) only once
  // the panel actually opens.
  const { data: unreadCount = 0 } = useUnreadNotificationCount(orgId ?? undefined);
  // Always-mounted subscription (this component lives in the always-mounted
  // Topbar) — the single SSE connection that keeps the badge and list fresh
  // for every consumer sharing the react-query cache. Its invalidation
  // targets both `notificationsQueryKey` and `unreadCountQueryKey`, so this
  // badge still updates live even though it no longer reads the list query.
  useNotificationStream(orgId ?? undefined);

  if (!orgId) return null;

  const badgeLabel = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <Popover className="relative">
      <PopoverButton
        aria-label={
          unreadCount > 0 ? t('bell.ariaLabelUnread', { count: unreadCount }) : t('bell.ariaLabel')
        }
        className="relative flex h-7 w-7 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
      >
        <Bell size={16} aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-none text-white"
          >
            {badgeLabel}
          </span>
        )}
      </PopoverButton>
      <PopoverPanel
        focus
        transition
        anchor="bottom end"
        className="z-50 overflow-hidden rounded-xl bg-white/95 shadow-lg ring-1 ring-zinc-950/10 backdrop-blur-xl transition [--anchor-gap:--spacing(2)] data-closed:opacity-0 dark:bg-zinc-800/95 dark:ring-white/10"
      >
        <NotificationCenter orgId={orgId} />
      </PopoverPanel>
    </Popover>
  );
}
