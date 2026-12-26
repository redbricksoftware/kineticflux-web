import { useTranslation } from 'react-i18next';
import { OrgLabel } from './OrgLabel';
import { UserMenu } from './UserMenu';
import { NotificationBell } from './NotificationBell';
import { ErrorConsoleDock } from './ErrorConsoleDock';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';
import { AppLink } from '@/components/ui';

export function Topbar() {
  const { t } = useTranslation('common');
  return (
    <header data-acts-at-once className="flex h-11 shrink-0 items-center justify-between border-b border-zinc-950/10 bg-white px-4 dark:border-white/10 dark:bg-zinc-900">
      <AppLink href="/" className="flex items-center gap-1.5 no-underline hover:no-underline">
        <img src="/logo.svg" alt={t('app.brand')} className="h-6 w-6 dark:hidden" />
        <img src="/logo_darkmode.svg" alt={t('app.brand')} className="h-6 w-6 hidden dark:block" />
        <span
          className="text-xl font-bold text-[#0B4B2A] dark:text-[#FAFAFA]"
          style={{ fontFamily: '"IBM Plex Sans", sans-serif' }}
        >
          {t('app.brand')}
        </span>
      </AppLink>
      <OrgLabel />
      <div className="flex items-center gap-3">
        <ErrorConsoleDock />
        <LanguageSwitcher compact />
        <ThemeToggle />
        <NotificationBell />
        <UserMenu />
      </div>
    </header>
  );
}
