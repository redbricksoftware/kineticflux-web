import { Link } from 'react-router';
import { OrgLabel } from './OrgLabel';
import { UserMenu } from './UserMenu';

export function Topbar() {
  return (
    <header className="flex h-11 shrink-0 items-center justify-between border-b border-border bg-muted px-4">
      <Link to="/" className="text-sm font-bold">⬢ integrationbuilder</Link>
      <OrgLabel />
      <UserMenu />
    </header>
  );
}
