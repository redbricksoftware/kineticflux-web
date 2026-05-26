import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/auth/authStore';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export function UserMenu() {
  const { t } = useTranslation('common');
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();
  const initials = (user?.name ?? user?.emailOrUserName ?? '?').slice(0, 2).toUpperCase();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={t('menu.userMenu')} className="flex items-center gap-2 rounded-md border border-border bg-bg px-2 py-1 text-xs hover:bg-muted">
        <Avatar className="h-6 w-6"><AvatarFallback>{initials}</AvatarFallback></Avatar>
        <span>{user?.name || user?.emailOrUserName}</span>
        {/* eslint-disable-next-line i18next/no-literal-string */}
        <span className="text-muted-fg" aria-hidden="true">▾</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => navigate('/settings/profile')}>
          {t('menu.profile')}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => window.open('/manual/', '_blank', 'noopener,noreferrer')}
        >
          {t('menu.manual')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={async () => {
            await logout();
            navigate('/login', { replace: true });
          }}
        >
          {t('menu.logout')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
