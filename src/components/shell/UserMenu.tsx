import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/auth/authStore';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  Dropdown,
  DropdownButton,
  DropdownMenu,
  DropdownItem,
  DropdownDivider,
} from '@/components/ui';

export function UserMenu() {
  const { t } = useTranslation('common');
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();
  const initials = (user?.name ?? user?.emailOrUserName ?? '?').slice(0, 2).toUpperCase();

  return (
    <Dropdown>
      <DropdownButton
        aria-label={t('menu.userMenu')}
        plain
        className="flex items-center gap-2 rounded-md border border-zinc-950/10 bg-white px-2 py-1 text-xs hover:bg-zinc-50 dark:border-white/10 dark:bg-zinc-900 dark:hover:bg-zinc-800"
      >
        <Avatar className="h-6 w-6"><AvatarFallback>{initials}</AvatarFallback></Avatar>
        <span>{user?.name || user?.emailOrUserName}</span>
        {/* eslint-disable-next-line i18next/no-literal-string */}
        <span className="text-zinc-500" aria-hidden="true">▾</span>
      </DropdownButton>
      <DropdownMenu anchor="bottom end">
        <DropdownItem onClick={() => navigate('/settings/profile')}>
          {t('menu.profile')}
        </DropdownItem>
        <DropdownItem
          onClick={() => window.open('/manual/', '_blank', 'noopener,noreferrer')}
        >
          {t('menu.manual')}
        </DropdownItem>
        <DropdownDivider />
        <DropdownItem
          onClick={async () => {
            await logout();
            navigate('/login', { replace: true });
          }}
        >
          {t('menu.logout')}
        </DropdownItem>
      </DropdownMenu>
    </Dropdown>
  );
}
