import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, Monitor, Moon, Sun } from 'lucide-react';
import { useAuthStore } from '@/auth/authStore';
import { useThemeStore, type ThemePref } from '@/stores/themeStore';
import { useIsNarrowScreen } from '@/hooks/useIsNarrowScreen';
import { confirmLeaving } from '@/hooks/useUnsavedChangesGuard';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  Dropdown,
  DropdownButton,
  DropdownMenu,
  DropdownItem,
  DropdownDivider,
  DropdownSection,
  DropdownHeading,
  DropdownLabel,
} from '@/components/ui';

const THEME_OPTIONS: ReadonlyArray<{ value: ThemePref; icon: typeof Sun; labelKey: string }> = [
  { value: 'light', icon: Sun, labelKey: 'theme.light' },
  { value: 'dark', icon: Moon, labelKey: 'theme.dark' },
  { value: 'system', icon: Monitor, labelKey: 'theme.system' },
];

export function UserMenu() {
  const { t } = useTranslation('common');
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const themePref = useThemeStore((s) => s.pref);
  const setThemePref = useThemeStore((s) => s.setPref);
  const showThemeInMenu = useIsNarrowScreen(640);
  const navigate = useNavigate();
  const initials = (user?.name ?? user?.emailOrUserName ?? '?').slice(0, 2).toUpperCase();
  const displayName = user?.name || user?.emailOrUserName;

  return (
    <Dropdown>
      <DropdownButton
        aria-label={displayName ? `${initials} ${displayName} — ${t('menu.userMenu')}` : `${initials} — ${t('menu.userMenu')}`}
        plain
        className="flex items-center gap-2 rounded-md border border-zinc-950/10 bg-white px-2 py-1 text-xs hover:bg-zinc-50 dark:border-white/10 dark:bg-zinc-900 dark:hover:bg-zinc-800"
      >
        <Avatar className="h-6 w-6 shrink-0"><AvatarFallback>{initials}</AvatarFallback></Avatar>
        <span className="hidden max-w-[10rem] truncate sm:inline">{displayName}</span>
        <ChevronDown className="shrink-0 text-zinc-500" aria-hidden="true" size={14} />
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
        {showThemeInMenu && (
          <>
            <DropdownDivider />
            <DropdownSection>
              <DropdownHeading>{t('theme.toggle')}</DropdownHeading>
              {THEME_OPTIONS.map(({ value, icon: Icon, labelKey }) => (
                <DropdownItem
                  key={value}
                  aria-current={themePref === value ? 'true' : undefined}
                  onClick={() => setThemePref(value)}
                >
                  <Icon data-slot="icon" size={14} aria-hidden="true" />
                  <DropdownLabel>{t(labelKey)}</DropdownLabel>
                  {themePref === value && (
                    <Check
                      size={14}
                      className="col-start-5 justify-self-end"
                      aria-hidden="true"
                    />
                  )}
                </DropdownItem>
              ))}
            </DropdownSection>
          </>
        )}
        <DropdownDivider />
        <DropdownItem
          onClick={() => {
            if (confirmLeaving()) void logout();
          }}
        >
          {t('menu.logout')}
        </DropdownItem>
      </DropdownMenu>
    </Dropdown>
  );
}
