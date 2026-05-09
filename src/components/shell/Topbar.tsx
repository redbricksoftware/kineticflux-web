import { Link } from 'react-router';
import { OrgLabel } from './OrgLabel';
import { UserMenu } from './UserMenu';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';

export function Topbar() {
  return (
    <header className="flex h-11 shrink-0 items-center justify-between border-b border-border bg-sidebar-bg px-4">
      <Link to="/" className="flex items-center gap-1.5">
        <img src="/logo.svg" alt="Kinetic Flux" className="h-6 w-6 dark:hidden" />
        <img src="/logo_darkmode.svg" alt="Kinetic Flux" className="h-6 w-6 hidden dark:block" />
        <span
          className="text-xl font-bold text-[#0B4B2A] dark:text-[#FAFAFA]"
          style={{ fontFamily: '"IBM Plex Sans", sans-serif' }}
        >
          Kinetic Flux
        </span>
      </Link>
      <OrgLabel />
      <div className="flex items-center gap-3">
        <LanguageSwitcher compact />
        <ThemeToggle />
        <UserMenu />
      </div>
    </header>
  );
}
