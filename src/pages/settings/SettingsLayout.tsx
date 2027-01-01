// web/src/pages/settings/SettingsLayout.tsx
import { NavLink, Outlet, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { useAuthStore } from '@/auth/authStore';
import { useNavOrgId } from '@/auth/useActiveOrgId';

export function SettingsLayout() {
  const { orgId = '' } = useParams<{ orgId: string }>();
  const secretsOrgId = useNavOrgId() ?? '';
  const has = useAuthStore((s) => s.hasPermission);
  const { t: tVault } = useTranslation('vault');
  const { t: tSettings } = useTranslation('settings');
  const orgBase = orgId ? `/organizations/${orgId}/settings` : '';

  const items = [
    { to: '/settings/profile', label: tSettings('nav.profile'), visible: !orgId },
    { to: '/settings/connected-apps', label: tSettings('nav.connectedApps'), visible: !orgId },
    { to: '/secrets', label: tSettings('nav.secrets'), visible: !!secretsOrgId && has(secretsOrgId, PermissionENUM.SECRET_MANAGE) },
    { to: `${orgBase}/assist`, label: tSettings('nav.assist'), visible: !!orgId && has(orgId, PermissionENUM.ASSIST_ORG_CONFIGURE) },
    { to: `${orgBase}/my-assist`, label: tSettings('nav.myAssistKey'), visible: !!orgId && has(orgId, PermissionENUM.FLOW_EDIT) },
    { to: `${orgBase}/usage`, label: tSettings('nav.usage'), visible: !!orgId && has(orgId, PermissionENUM.ORGANIZATION_READ) },
    { to: `${orgBase}/connectors`, label: tSettings('nav.connectors'), visible: !!orgId && has(orgId, PermissionENUM.CONNECTOR_MANAGE) },
    { to: `${orgBase}/agents`, label: tSettings('nav.agents'), visible: !!orgId && has(orgId, PermissionENUM.AGENT_READ) },
    { to: `${orgBase}/mcp-servers`, label: tSettings('nav.mcpServers'), visible: !!orgId && has(orgId, PermissionENUM.MCP_SERVER_READ) },
    { to: `${orgBase}/connected-apps`, label: tSettings('nav.connectedApps'), visible: !!orgId && has(orgId, PermissionENUM.MEMBERSHIP_MANAGE) },
    { to: `${orgBase}/members`, label: tSettings('nav.members'), visible: !!orgId && has(orgId, PermissionENUM.MEMBERSHIP_MANAGE) },
    { to: `${orgBase}/vault`, label: tVault('nav.label'), visible: !!orgId && (has(orgId, PermissionENUM.MANAGE_ORG_VAULT) || has(orgId, PermissionENUM.VIEW_ORG_VAULT_STATUS)) },
    { to: `${orgBase}/tier-policy`, label: tSettings('nav.tierPolicy'), visible: !!orgId && has(orgId, PermissionENUM.PROVIDER_ALLOWLIST_MANAGE) },
    { to: `${orgBase}/billing`, label: tSettings('nav.billing'), visible: !!orgId && has(orgId, PermissionENUM.BILLING_MANAGE) },
  ].filter((i) => i.visible);

  return (
    <div className="mx-auto max-w-5xl p-6">
      <nav aria-label={tSettings('navigationAriaLabel')}>
        <ul className="mb-6 flex flex-wrap gap-x-4 gap-y-2 border-b border-zinc-950/10 dark:border-white/10">
          {items.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                className={({ isActive }) =>
                  `block whitespace-nowrap pb-2 text-sm font-medium ${isActive ? 'border-b-2 border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400' : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'}`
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
