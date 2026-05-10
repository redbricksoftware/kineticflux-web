// web/src/pages/settings/SettingsLayout.tsx
import { NavLink, Outlet, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useAuthStore } from '@/auth/authStore';

export function SettingsLayout() {
  const { orgId = '' } = useParams<{ orgId: string }>();
  const has = useAuthStore((s) => s.hasPermission);
  const { t } = useTranslation('vault');

  const items = [
    { to: 'profile',    label: 'Profile',     visible: !orgId },
    { to: 'assist',     label: 'Assist',      visible: !!orgId && has(orgId, PermissionENUM.ASSIST_ORG_CONFIGURE) },
    { to: 'usage',      label: 'Usage',       visible: !!orgId && has(orgId, PermissionENUM.ORGANIZATION_READ) },
    { to: 'connectors', label: 'Connectors',  visible: !!orgId && has(orgId, PermissionENUM.CONNECTOR_MANAGE) },
    { to: 'vault',      label: t('nav.label'), visible: !!orgId && (has(orgId, PermissionENUM.MANAGE_ORG_VAULT) || has(orgId, PermissionENUM.VIEW_ORG_VAULT_STATUS)) },
  ].filter((i) => i.visible);

  return (
    <div className="mx-auto max-w-5xl p-6 grid grid-cols-[200px_1fr] gap-8">
      <nav className="space-y-1">
        {items.map((i) => (
          <NavLink
            key={i.to}
            to={i.to}
            className={({ isActive }) =>
              `block rounded px-3 py-2 text-sm ${isActive ? 'bg-zinc-100 font-medium' : 'text-zinc-600 hover:bg-zinc-50'}`
            }
          >
            {i.label}
          </NavLink>
        ))}
      </nav>
      <div className="min-w-0">
        <Outlet />
      </div>
    </div>
  );
}
