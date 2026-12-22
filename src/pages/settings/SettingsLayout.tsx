// web/src/pages/settings/SettingsLayout.tsx
import { NavLink, Outlet, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { useAuthStore } from '@/auth/authStore';

export function SettingsLayout() {
  const { orgId = '' } = useParams<{ orgId: string }>();
  const has = useAuthStore((s) => s.hasPermission);
  const { t: tVault } = useTranslation('vault');
  const { t: tSettings } = useTranslation('settings');

  const items = [
    { to: 'profile',    label: tSettings('nav.profile'),    visible: !orgId },
    { to: 'connected-apps', label: tSettings('nav.connectedApps'), visible: !orgId },
    { to: 'assist',     label: tSettings('nav.assist'),     visible: !!orgId && has(orgId, PermissionENUM.ASSIST_ORG_CONFIGURE) },
    { to: 'my-assist',  label: tSettings('nav.myAssistKey'), visible: !!orgId && has(orgId, PermissionENUM.FLOW_EDIT) },
    { to: 'usage',      label: tSettings('nav.usage'),      visible: !!orgId && has(orgId, PermissionENUM.ORGANIZATION_READ) },
    { to: 'connectors', label: tSettings('nav.connectors'), visible: !!orgId && has(orgId, PermissionENUM.CONNECTOR_MANAGE) },
    { to: 'agents',     label: tSettings('nav.agents'),     visible: !!orgId && has(orgId, PermissionENUM.AGENT_READ) },
    { to: 'mcp-servers', label: tSettings('nav.mcpServers'), visible: !!orgId && has(orgId, PermissionENUM.MCP_SERVER_READ) },
    { to: 'connected-apps', label: tSettings('nav.connectedApps'), visible: !!orgId && has(orgId, PermissionENUM.MEMBERSHIP_MANAGE) },
    { to: 'vault',      label: tVault('nav.label'),         visible: !!orgId && (has(orgId, PermissionENUM.MANAGE_ORG_VAULT) || has(orgId, PermissionENUM.VIEW_ORG_VAULT_STATUS)) },
    { to: 'tier-policy', label: tSettings('nav.tierPolicy'), visible: !!orgId && has(orgId, PermissionENUM.PROVIDER_ALLOWLIST_MANAGE) },
    { to: 'billing',    label: tSettings('nav.billing'),    visible: !!orgId && has(orgId, PermissionENUM.BILLING_MANAGE) },
  ].filter((i) => i.visible);

  return (
    <div className="mx-auto max-w-5xl p-6">
      <nav aria-label={tSettings('navigationAriaLabel')}>
        <ul className="flex gap-4 border-b border-zinc-950/10 dark:border-white/10 mb-6">
          {items.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                className={({ isActive }) =>
                  `block pb-2 text-sm font-medium ${isActive ? 'border-b-2 border-blue-600 text-blue-600' : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'}`
                }
              >
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <Outlet />
    </div>
  );
}
