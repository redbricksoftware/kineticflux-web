import { useTranslation } from 'react-i18next';
import { Menu, X } from 'lucide-react';
import { OrgLabel } from './OrgLabel';
import { UserMenu } from './UserMenu';
import { NotificationBell } from './NotificationBell';
import { ErrorConsoleDock } from './ErrorConsoleDock';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';
import { AppLink } from '@/components/ui';

interface TopbarProps {
  mobileNavOpen?: boolean;
  onToggleMobileNav?: () => void;
}

export function Topbar({ mobileNavOpen = false, onToggleMobileNav }: TopbarProps) {
  const { t } = useTranslation('common');
  return (
    <header
      data-acts-at-once
      className="flex h-11 shrink-0 items-center justify-between gap-1.5 border-b border-zinc-950/10 bg-white px-2 sm:gap-3 sm:px-4 dark:border-white/10 dark:bg-zinc-900"
    >
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {onToggleMobileNav && (
          <button
            type="button"
            data-testid="mobile-nav-toggle"
            aria-label={mobileNavOpen ? t('nav.closeMenu') : t('nav.openMenu')}
            aria-expanded={mobileNavOpen}
            onClick={onToggleMobileNav}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-fg hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
          >
            {mobileNavOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
          </button>
        )}
        <AppLink href="/" className="flex shrink-0 items-center gap-1.5 no-underline hover:no-underline">
          <img src="/logo.svg" alt={t('app.brand')} className="h-6 w-6 dark:hidden" />
          <img src="/logo_darkmode.svg" alt={t('app.brand')} className="hidden h-6 w-6 dark:block" />
          <span
            className="hidden whitespace-nowrap text-xl font-bold text-[#0B4B2A] sm:inline dark:text-[#FAFAFA]"
            style={{ fontFamily: '"IBM Plex Sans", sans-serif' }}
          >
            {t('app.brand')}
          </span>
        </AppLink>
      </div>
      <div className="flex min-w-0 flex-1 justify-center">
        <OrgLabel />
      </div>
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
        <ErrorConsoleDock />
        <LanguageSwitcher compact />
        <div className="hidden sm:flex">
          <ThemeToggle />
        </div>
        <NotificationBell />
        <UserMenu />
      </div>
    </header>
  );
}
