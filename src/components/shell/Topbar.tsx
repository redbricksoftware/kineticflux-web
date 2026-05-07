import { Link } from 'react-router';
import { OrgLabel } from './OrgLabel';
import { UserMenu } from './UserMenu';

export function Topbar() {
  return (
    <header className="flex h-11 shrink-0 items-center justify-between border-b border-border bg-muted px-4">
      <Link to="/" className="flex items-center gap-1.5">
        <img src="/logo.svg" alt="Kinetic Flux" className="h-6 w-6" />
        <span className="text-xl font-bold" style={{ color: '#0B4B2A', fontFamily: '"IBM Plex Sans", sans-serif' }}>Kinetic Flux</span>
      </Link>
      <OrgLabel />
      <UserMenu />
    </header>
  );
}
