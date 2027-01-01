import { useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  Home,
  ScrollText,
  KeyRound,
  ChevronDown,
  ChevronRight,
  Workflow,
  Users,
  Building2,
  Bot,
  LayoutTemplate,
  ShieldCheck,
  Sparkles,
  Shield,
  Settings,
  User,
  Plus,
  Plug,
  Coins,
  DollarSign,
  Lock,
  Globe,
  Gauge,
  GitBranch,
  Boxes,
  AlertCircle,
  FileClock,
  FileWarning,
  Activity,
  HeartPulse,
  Layers,
  UserCog,
  FlaskConical,
  Network,
  Receipt,
  Server,
  Webhook,
  PlugZap,
  Trash2,
  Ban,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { useAuthStore } from '@/auth/authStore';
import { useNavOrgId } from '@/auth/useActiveOrgId';
import { useImpersonationCurrent } from '@/api/platform/useImpersonationCurrent';
import { useListFlows } from '@/api/flows/useListFlows';
import { cn } from '@/lib/utils';
import { resolveGradient } from '@/lib/gradients';

const MAX_NAV_FLOWS = 10;

function SectionHeader({ label }: { label: string }) {
  return (
    <p className="mb-1 mt-5 px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-fg first:mt-0">
      {label}
    </p>
  );
}

interface NavItemProps {
  to: string;
  icon: LucideIcon;
  label: string;
  end?: boolean;
}

function NavItem({ to, icon: Icon, label, end }: NavItemProps) {
  return (
    <NavLink
      to={to}
      end={end}
      title={label}
      className={({ isActive }) =>
        cn(
          'flex h-8 items-center gap-2.5 rounded-md px-2 text-sm transition-colors',
          isActive
            ? 'bg-border font-medium text-fg'
            : 'text-muted-fg hover:bg-muted hover:text-fg',
        )
      }
    >
      <Icon size={15} strokeWidth={1.75} />
      <span className="truncate">{label}</span>
    </NavLink>
  );
}

interface SidebarProps {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export function Sidebar({ mobileOpen = false, onCloseMobile }: SidebarProps = {}) {
  const { t } = useTranslation(['common', 'admin', 'settings', 'flows', 'platform', 'org-assist']);
  const has = useAuthStore((s) => s.hasPermission);
  const primaryOrgId = useNavOrgId() ?? '';
  const isImpersonating = Boolean(useImpersonationCurrent().data?.session);
  const isAdmin = has(null, PermissionENUM.PLATFORM_ADMIN);
  // Checked on its own rather than folded into isAdmin: /admin/connector-apps
  // gates on CONNECTOR_APP_CONFIGURE, and hasPermission is a literal lookup —
  // PLATFORM_ADMIN is not a wildcard — so an access token issued before the
  // RBAC seed granted it would otherwise show a nav item that 403s.
  const canConfigureConnectorApps = has(null, PermissionENUM.CONNECTOR_APP_CONFIGURE);
  const canEdit = has(primaryOrgId, PermissionENUM.FLOW_EDIT);

  const { data: flows } = useListFlows(primaryOrgId);
  const activeFlows = flows?.filter((f) => f.isActive) ?? [];
  // Nav shows only the most recently touched flows; the full list lives on
  // /flows (the parent link) and the badge reports active flows count.
  const recentFlows = activeFlows
    .slice()
    .sort(
      (a, b) =>
        new Date(b.updatedAt ?? b.createdAt ?? 0).getTime() -
        new Date(a.updatedAt ?? a.createdAt ?? 0).getTime(),
    )
    .slice(0, MAX_NAV_FLOWS);

  const [adminOpen, setAdminOpen] = useState(false);
  const [platformOpen, setPlatformOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const canReadFlows = has(primaryOrgId, PermissionENUM.FLOW_READ);
  const canConfigureAssist = has(primaryOrgId, PermissionENUM.ASSIST_ORG_CONFIGURE);
  const canManageSecrets = has(primaryOrgId, PermissionENUM.SECRET_MANAGE);
  const canManageConnectors = has(primaryOrgId, PermissionENUM.CONNECTOR_MANAGE);
  const canSeeVault =
    has(primaryOrgId, PermissionENUM.MANAGE_ORG_VAULT) ||
    has(primaryOrgId, PermissionENUM.VIEW_ORG_VAULT_STATUS);
  const canSeeMcpServers = has(primaryOrgId, PermissionENUM.MCP_SERVER_READ);
  const canSeeDependencyAtlas = has(primaryOrgId, PermissionENUM.ORG_DEPENDENCY_GRAPH_READ);

  const navigate = useNavigate();

  useEffect(() => {
    if (!mobileOpen || !onCloseMobile) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const navContent = (
    <>
      <SectionHeader label={t('common:nav.workspace')} />
      <NavItem to="/home" icon={Home} label={t('common:nav.home')} end />
      <NavItem to="/logs" icon={ScrollText} label={t('common:nav.runsAndLogs')} />
      {canReadFlows && (
        <NavItem to="/assist" icon={Sparkles} label={t('org-assist:navLabel')} />
      )}

      <SectionHeader label={t('common:nav.workflows')} />

      <div>
        <div className="flex items-center gap-0">
          <NavLink
            to="/flows"
            end
            className={({ isActive }) =>
              cn(
                'flex h-8 flex-1 items-center gap-2.5 px-2 text-sm transition-colors',
                canEdit ? 'rounded-l-md' : 'rounded-md',
                isActive
                  ? 'bg-border font-medium text-fg'
                  : 'text-muted-fg hover:bg-muted hover:text-fg',
              )
            }
          >
            <Workflow size={15} strokeWidth={1.75} />
            <span className="flex-1 truncate">{t('common:nav.flows')}</span>
            {activeFlows.length > 0 && (
              <span className="rounded-full bg-border px-1.5 py-0 text-[10px] font-medium text-muted-fg">
                {activeFlows.length}
              </span>
            )}
          </NavLink>
          {canEdit && (
            <button
              type="button"
              aria-label={t('flows:list.newFlow')}
              onClick={() => navigate('/flows?new=1')}
              className="flex h-8 w-6 items-center justify-center rounded-r-md text-muted-fg transition-colors hover:bg-muted hover:text-fg"
            >
              <Plus size={13} />
            </button>
          )}
        </div>

        <div className="ml-3 mt-0.5 flex flex-col gap-0.5 border-l border-border pl-2">
          {recentFlows.map((flow) => (
            <NavLink
              key={flow.flowId}
              to={`/flows/${flow.flowId}`}
              className={({ isActive }) =>
                cn(
                  'flex h-7 items-center gap-2 rounded-md px-1.5 text-sm transition-colors',
                  isActive
                    ? 'bg-border font-medium text-fg'
                    : 'text-muted-fg hover:bg-muted hover:text-fg',
                )
              }
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${resolveGradient(flow.gradient)}`}
                aria-hidden="true"
              />
              <span className="truncate text-xs">{flow.name}</span>
            </NavLink>
          ))}

          {flows && flows.length > recentFlows.length && (
            <NavLink
              to="/flows"
              end
              className="flex h-7 items-center gap-2 rounded-md px-1.5 text-xs text-muted-fg transition-colors hover:bg-muted hover:text-fg"
            >
              {t('flows:list.seeAll', { total: flows.length })}
            </NavLink>
          )}
        </div>
      </div>

      {isAdmin && (
        <>
          <SectionHeader label={t('common:nav.admin')} />
          <button
            type="button"
            aria-expanded={adminOpen}
            onClick={() => setAdminOpen((o) => !o)}
            className="flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-sm text-muted-fg transition-colors hover:bg-muted hover:text-fg"
          >
            <Shield size={15} strokeWidth={1.75} />
            <span className="flex-1 text-left">{t('common:nav.admin')}</span>
            {adminOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          </button>

          {adminOpen && (
            <div className="ml-3 mt-0.5 flex flex-col gap-0.5 border-l border-border pl-2">
              <NavItem to="/admin/users" icon={Users} label={t('admin:nav.users')} />
              <NavItem to="/admin/organizations" icon={Building2} label={t('admin:nav.organizations')} />
              <NavItem to="/admin/component-ai-metadata" icon={Bot} label={t('admin:nav.componentAi')} />
              <NavItem to="/admin/templates" icon={LayoutTemplate} label={t('admin:nav.templates')} />
              <NavItem to="/admin/community-review" icon={ShieldCheck} label={t('admin:nav.communityReview')} />
              <NavItem to="/admin/assist-config" icon={Sparkles} label={t('settings:nav.assist')} />
              {canConfigureConnectorApps && (
                <NavItem to="/admin/connector-apps" icon={PlugZap} label={t('admin:nav.connectorApps')} />
              )}
              <NavItem to="/admin/token-svc" icon={Coins} label={t('admin:nav.tokenSvc')} />
              <NavItem to="/admin/eval" icon={FlaskConical} label={t('admin:nav.evalSvc')} />
              <NavItem to="/admin/quotes" icon={Receipt} label={t('admin:nav.quotes')} />
              <NavItem to="/admin/settings/pro-service-quotes" icon={Receipt} label={t('admin:nav.proServiceQuoteSettings')} />
            </div>
          )}

          {/* Platform tools rely on cross-org admin reads that the backend
              suppresses mid-impersonation — hide the section so users don't
              navigate into a route that would only render the "End
              impersonation" empty state (see PlatformLayout). */}
          {!isImpersonating && (
            <>
              <button
                type="button"
                aria-expanded={platformOpen}
                onClick={() => setPlatformOpen((o) => !o)}
                className="flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-sm text-muted-fg transition-colors hover:bg-muted hover:text-fg"
              >
                <Globe size={15} strokeWidth={1.75} />
                <span className="flex-1 text-left">{t('platform:section.sidebar')}</span>
                {platformOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              </button>

              {platformOpen && (
                <div className="ml-3 mt-0.5 flex flex-col gap-0.5 border-l border-border pl-2">
                  <NavItem to="/platform" end icon={Gauge} label={t('platform:nav.dashboard')} />
                  <NavItem to="/platform/flows" icon={GitBranch} label={t('platform:nav.flows')} />
                  <NavItem to="/platform/drift" icon={Boxes} label={t('platform:nav.drift')} />
                  <NavItem
                    to="/platform/flow-interface-health"
                    icon={FileWarning}
                    label={t('platform:nav.flowInterfaceHealth')}
                  />
                  <NavItem to="/platform/runs/failed" icon={AlertCircle} label={t('platform:nav.failedRuns')} />
                  <NavItem to="/platform/audit" icon={FileClock} label={t('platform:nav.auditLog')} />
                  <NavItem to="/platform/health" icon={HeartPulse} label={t('platform:nav.systemHealth')} />
                  <NavItem to="/platform/queue-health" icon={Layers} label={t('platform:nav.queueHealth')} />
                  <NavItem to="/platform/webhook-deliverability" icon={Webhook} label={t('platform:nav.webhookDeliverability')} />
                  <NavItem to="/platform/connector-vendor-health" icon={PlugZap} label={t('platform:nav.connectorVendorHealth')} />
                  <NavItem to="/platform/cost-usage" icon={DollarSign} label={t('platform:nav.costUsage')} />
                  <NavItem to="/platform/logs" icon={Activity} label={t('platform:nav.eventLog')} />
                  <NavItem
                    to="/platform/impersonate/history"
                    icon={UserCog}
                    label={t('platform:nav.impersonateHistory')}
                  />
                  <NavItem
                    to="/platform/deleted-flows"
                    icon={Trash2}
                    label={t('platform:nav.deletedFlows')}
                  />
                  <NavItem
                    to="/platform/unbillable-usage"
                    icon={Ban}
                    label={t('platform:nav.unbillableUsage')}
                  />
                </div>
              )}
            </>
          )}
        </>
      )}

      <div className="mt-auto pt-3 border-t border-border">
        <button
          type="button"
          aria-expanded={settingsOpen}
          onClick={() => setSettingsOpen((o) => !o)}
          className="flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-sm text-muted-fg transition-colors hover:bg-muted hover:text-fg"
        >
          <Settings size={15} strokeWidth={1.75} />
          <span className="flex-1 text-left">{t('common:nav.settings')}</span>
          {settingsOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </button>

        {settingsOpen && (
          <div className="ml-3 mt-0.5 flex flex-col gap-0.5 border-l border-border pl-2">
            <NavItem to="/settings/profile" icon={User} label={t('settings:nav.profile')} />
            {canConfigureAssist && primaryOrgId && (
              <NavItem
                to={`/organizations/${primaryOrgId}/settings/assist`}
                icon={Sparkles}
                label={t('settings:nav.assist')}
              />
            )}
            {canManageSecrets && (
              <NavItem to="/secrets" icon={KeyRound} label={t('settings:nav.secrets')} />
            )}
            {primaryOrgId && canManageConnectors && (
              <NavItem
                to={`/organizations/${primaryOrgId}/settings/connectors`}
                icon={Plug}
                label={t('settings:nav.connectors')}
              />
            )}
            {primaryOrgId && has(primaryOrgId, PermissionENUM.AGENT_READ) && (
              <NavItem
                to={`/organizations/${primaryOrgId}/settings/agents`}
                icon={Server}
                label={t('settings:nav.agents')}
              />
            )}
            {primaryOrgId && canSeeMcpServers && (
              <NavItem
                to={`/organizations/${primaryOrgId}/settings/mcp-servers`}
                icon={Network}
                label={t('settings:nav.mcpServers')}
              />
            )}
            {primaryOrgId && canSeeVault && (
              <NavItem
                to={`/organizations/${primaryOrgId}/settings/vault`}
                icon={Lock}
                label={t('settings:nav.vault')}
              />
            )}
            {primaryOrgId && (
              <NavItem
                to={`/organizations/${primaryOrgId}/settings/usage`}
                icon={Coins}
                label={t('settings:nav.usage')}
              />
            )}
            {primaryOrgId && canSeeDependencyAtlas && (
              <NavItem
                to={`/organizations/${primaryOrgId}/admin/dependency-graph`}
                icon={Network}
                label={t('admin:nav.dependencyAtlas')}
              />
            )}
          </div>
        )}
      </div>
    </>
  );

  return (
    <>
      <nav
        data-acts-at-once
        className="hidden w-56 shrink-0 flex-col overflow-y-auto border-r border-border bg-sidebar-bg p-3 lg:flex"
      >
        {navContent}
      </nav>
      {mobileOpen && (
        <div
          data-testid="mobile-nav-drawer"
          className="fixed inset-0 z-50 flex lg:hidden"
        >
          <div
            aria-hidden="true"
            className="fixed inset-0 bg-black/40"
            onClick={onCloseMobile}
          />
          <nav
            data-acts-at-once
            aria-label={t('common:nav.workspace')}
            onClick={(e) => {
              if ((e.target as HTMLElement).closest('a')) onCloseMobile?.();
            }}
            className="relative z-10 flex h-full w-64 max-w-[80vw] shrink-0 flex-col overflow-y-auto border-r border-border bg-sidebar-bg p-3 shadow-xl"
          >
            <div className="mb-2 flex items-center justify-end">
              <button
                type="button"
                aria-label={t('common:nav.closeMenu')}
                onClick={onCloseMobile}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-fg hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            {navContent}
          </nav>
        </div>
      )}
    </>
  );
}
