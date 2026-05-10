import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router';
import {
  Home,
  ScrollText,
  Calendar,
  KeyRound,
  ChevronDown,
  ChevronRight,
  Workflow,
  Users,
  Building2,
  Bot,
  LayoutTemplate,
  Sparkles,
  Shield,
  Settings,
  User,
  Plus,
  Plug,
  Coins,
  Lock,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useAuthStore } from '@/auth/authStore';
import { useListFlows } from '@/api/flows/useListFlows';
import { cn } from '@/lib/utils';
import { resolveGradient } from '@/modals/TemplatesCatalogModal/gradients';

// ── Sub-components ────────────────────────────────────────────────────────────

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

// ── Sidebar ───────────────────────────────────────────────────────────────────

export function Sidebar() {
  const has = useAuthStore((s) => s.hasPermission);
  const primaryOrgId = useAuthStore(
    (s) => s.userPermissions.find((p) => p.organizationId !== null)?.organizationId ?? '',
  );
  const isAdmin = has(null, PermissionENUM.PLATFORM_ADMIN);
  const canEdit = has(primaryOrgId, PermissionENUM.FLOW_EDIT);

  const { data: flows } = useListFlows(primaryOrgId);
  const activeFlows = flows?.filter((f) => f.isActive) ?? [];

  const [flowsOpen, setFlowsOpen] = useState(true);
  const [adminOpen, setAdminOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const canConfigureAssist = has(primaryOrgId, PermissionENUM.ASSIST_ORG_CONFIGURE);
  const canSeeVault =
    has(primaryOrgId, PermissionENUM.MANAGE_ORG_VAULT) ||
    has(primaryOrgId, PermissionENUM.VIEW_ORG_VAULT_STATUS);

  const navigate = useNavigate();

  return (
    <nav className="flex w-52 shrink-0 flex-col overflow-y-auto border-r border-border bg-sidebar-bg p-3">

      {/* ── WORKSPACE ── */}
      <SectionHeader label="Workspace" />
      <NavItem to="/home" icon={Home} label="Home" end />
      <NavItem to="/logs" icon={ScrollText} label="Runs &amp; Logs" />
      <NavItem to="/schedules" icon={Calendar} label="Schedules" />

      {/* ── WORKFLOWS ── */}
      <SectionHeader label="Workflows" />

      {/* Flows collapsible header */}
      <div>
        <div className="flex items-center gap-0">
          <NavLink
            to="/flows"
            end
            className={({ isActive }) =>
              cn(
                'flex h-8 flex-1 items-center gap-2.5 rounded-l-md px-2 text-sm transition-colors',
                isActive
                  ? 'bg-border font-medium text-fg'
                  : 'text-muted-fg hover:bg-muted hover:text-fg',
              )
            }
          >
            <Workflow size={15} strokeWidth={1.75} />
            <span className="flex-1 truncate">Flows</span>
            {flows && flows.length > 0 && (
              <span className="rounded-full bg-border px-1.5 py-0 text-[10px] font-medium text-muted-fg">
                {flows.length}
              </span>
            )}
          </NavLink>
          <button
            type="button"
            aria-label={flowsOpen ? 'Collapse flows' : 'Expand flows'}
            onClick={() => setFlowsOpen((o) => !o)}
            className="flex h-8 w-6 items-center justify-center rounded-r-md text-muted-fg transition-colors hover:bg-muted hover:text-fg"
          >
            {flowsOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          </button>
        </div>

        {/* Flow sub-items */}
        {flowsOpen && (
          <div className="ml-3 mt-0.5 flex flex-col gap-0.5 border-l border-border pl-2">
            {activeFlows.map((flow) => (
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

            {canEdit && (
              <button
                type="button"
                onClick={() => navigate('/flows?new=1')}
                className="flex h-7 items-center gap-2 rounded-md px-1.5 text-xs text-muted-fg transition-colors hover:bg-muted hover:text-fg"
              >
                <Plus size={12} />
                New Flow
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── ADMIN (permission-gated) ── */}
      {isAdmin && (
        <>
          <SectionHeader label="Admin" />
          <button
            type="button"
            onClick={() => setAdminOpen((o) => !o)}
            className="flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-sm text-muted-fg transition-colors hover:bg-muted hover:text-fg"
          >
            <Shield size={15} strokeWidth={1.75} />
            <span className="flex-1 text-left">Admin</span>
            {adminOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          </button>

          {adminOpen && (
            <div className="ml-3 mt-0.5 flex flex-col gap-0.5 border-l border-border pl-2">
              <NavItem to="/admin/users" icon={Users} label="Users" />
              <NavItem to="/admin/organizations" icon={Building2} label="Organizations" />
              <NavItem to="/admin/component-ai-metadata" icon={Bot} label="Component AI" />
              <NavItem to="/admin/templates" icon={LayoutTemplate} label="Templates" />
              <NavItem to="/admin/assist-config" icon={Sparkles} label="Assist Config" />
              <NavItem to="/admin/token-svc" icon={Coins} label="Token-svc admin" />
            </div>
          )}
        </>
      )}

      {/* ── SETTINGS ── */}
      <div className="mt-auto pt-3 border-t border-border">
        <button
          type="button"
          onClick={() => setSettingsOpen((o) => !o)}
          className="flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-sm text-muted-fg transition-colors hover:bg-muted hover:text-fg"
        >
          <Settings size={15} strokeWidth={1.75} />
          <span className="flex-1 text-left">Settings</span>
          {settingsOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </button>

        {settingsOpen && (
          <div className="ml-3 mt-0.5 flex flex-col gap-0.5 border-l border-border pl-2">
            <NavItem to="/settings/profile" icon={User} label="Profile" />
            {canConfigureAssist && primaryOrgId && (
              <NavItem
                to={`/organizations/${primaryOrgId}/settings/assist`}
                icon={Sparkles}
                label="Assist Config"
              />
            )}
            <NavItem to="/secrets" icon={KeyRound} label="Secrets" />
            {primaryOrgId && (
              <NavItem
                to={`/organizations/${primaryOrgId}/settings/connectors`}
                icon={Plug}
                label="Connectors"
              />
            )}
            {primaryOrgId && canSeeVault && (
              <NavItem
                to={`/organizations/${primaryOrgId}/settings/vault`}
                icon={Lock}
                label="Vault"
              />
            )}
            {primaryOrgId && (
              <NavItem
                to={`/organizations/${primaryOrgId}/settings/usage`}
                icon={Coins}
                label="Token usage"
              />
            )}
          </div>
        )}
      </div>
    </nav>
  );
}
