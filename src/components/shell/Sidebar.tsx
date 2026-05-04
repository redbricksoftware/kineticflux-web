import { NavLink } from 'react-router';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useAuthStore } from '@/auth/authStore';
import { cn } from '@/lib/utils';

interface NavItem {
  to: string;
  label: string;
  icon: string;
  requiredPermission?: PermissionENUM;
}

const items: NavItem[] = [
  { to: '/flows', label: 'Flows', icon: '⤳' },
  { to: '/admin/users', label: 'Users', icon: '👥', requiredPermission: PermissionENUM.PLATFORM_ADMIN },
  { to: '/admin/organizations', label: 'Organizations', icon: '🏢', requiredPermission: PermissionENUM.PLATFORM_ADMIN },
  { to: '/admin/component-ai-metadata', label: 'Component AI', icon: '🤖', requiredPermission: PermissionENUM.PLATFORM_ADMIN },
  { to: '/admin/templates', label: 'Templates', icon: '📋', requiredPermission: PermissionENUM.PLATFORM_ADMIN },
  { to: '/admin/assist-config', label: 'Assist Config', icon: '✦', requiredPermission: PermissionENUM.PLATFORM_ADMIN },
  { to: '/settings/profile', label: 'Settings', icon: '⚙' },
];

export function Sidebar() {
  const has = useAuthStore((s) => s.hasPermission);
  const visible = items.filter((it) => !it.requiredPermission || has(null, it.requiredPermission));

  return (
    <nav className="w-44 shrink-0 border-r border-border bg-muted p-3 text-xs">
      {visible.map((it) => (
        <NavLink
          key={it.to}
          to={it.to}
          className={({ isActive }) =>
            cn(
              'flex items-center gap-2 rounded-md px-2 py-1.5',
              isActive ? 'bg-border font-semibold text-fg' : 'text-muted-fg hover:text-fg',
            )
          }
        >
          <span>{it.icon}</span>
          <span>{it.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
