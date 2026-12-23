import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { McpServerModeENUM, PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import {
  Tabs,
  TabList,
  Tab,
  TabPanels,
  TabPanel,
  StatusBadge,
  Switch,
  AppLink,
  CancelButton,
  LoadFailed,
  RefreshFailed,
  LoadingState,
  EditsOf,
} from '@/components/ui';
import { useAuthStore } from '@/auth/authStore';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useAlertStore } from '@/stores/alertStore';
import { messageFor } from '@/lib/httpError';
import { useMcpServer } from '@/api/mcp-servers/useMcpServers';
import { useUpdateMcpServer } from '@/api/mcp-servers/useMcpServerMutations';
import { canonicalUrlFor } from './mcpServerUtils';
import { FlowsTab } from './FlowsTab';
import { ClientsTab } from './ClientsTab';
import { ConnectionTab } from './ConnectionTab';
import { SettingsTab } from './SettingsTab';

const TAB_VALUES = ['flows', 'clients', 'connection', 'settings'] as const;
type TabValue = (typeof TAB_VALUES)[number];

function isTabValue(s: string | null): s is TabValue {
  return s === 'flows' || s === 'clients' || s === 'connection' || s === 'settings';
}

/**
 * MCP server detail page (program D tasks 13+14+15) — tabbed shell (Flows |
 * Clients | Connection | Settings) mirroring `OrganizationDetailPage`'s
 * URL-driven-tab pattern. Flows tab (task 13): toolset preview + eligible-
 * flow picker. Clients tab (task 14): M2M OAuth client mint/list/revoke.
 * Connection tab (task 14): canonical URL, per-client setup instructions,
 * and the PRM discovery URL. Settings tab (task 15, spec §10): rename,
 * description, sync timeout, mode, and the confirm-gated slug (canonical
 * URL) change.
 */
export function McpServerDetail() {
  const { t } = useTranslation(['mcp-servers', 'common']);
  const orgId = useActiveOrgId() ?? '';
  const { id = '' } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const has = useAuthStore((s) => s.hasPermission);
  const pushAlert = useAlertStore((s) => s.push);

  const tab: TabValue = isTabValue(searchParams.get('tab')) ? (searchParams.get('tab') as TabValue) : 'flows';
  const selectedIndex = TAB_VALUES.indexOf(tab);

  const canManage = has(orgId, PermissionENUM.MCP_SERVER_MANAGE);
  const query = useMcpServer(orgId, id);
  const { data: server, isLoading } = query;
  const updateMutation = useUpdateMcpServer(orgId);

  const [copied, setCopied] = useState(false);

  function changeTab(index: number) {
    const next = TAB_VALUES[index];
    if (!next) return;
    const sp = new URLSearchParams(searchParams);
    sp.set('tab', next);
    setSearchParams(sp, { replace: true });
  }

  const handleToggleEnabled = (next: boolean) => {
    if (!server) return;
    updateMutation.mutate(
      { mcpServerId: server.mcpServerId, body: { isEnabled: next } },
      {
        onError: (err: unknown) => {
          pushAlert({ variant: 'error', title: messageFor(err, t) });
        },
      },
    );
  };

  const handleCopy = async () => {
    if (!server) return;
    try {
      await navigator.clipboard.writeText(server.canonicalUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      pushAlert({ variant: 'error', title: t('card.copyFailed') });
    }
  };

  if (isLoading) {
    return <LoadingState label={t('common:status.loading')} />;
  }

  if (!server) {
    return (
      <div className="space-y-4">
        <AppLink href={`/organizations/${orgId}/settings/mcp-servers`}>{t('title')}</AppLink>
        <LoadFailed query={query} title={t('detail.couldNotLoad')} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* In an outage never instead of the page: it may hold a client secret that is shown once, or unsaved edits. */}
      <RefreshFailed query={query}>{t('detail.mayBeOutdated')}</RefreshFailed>
      <nav className="text-xs text-zinc-500 dark:text-zinc-400">
        <AppLink href={`/organizations/${orgId}/settings/mcp-servers`}>{t('title')}</AppLink>
        <span className="mx-1">/</span>
        <span className="text-zinc-950 dark:text-white">{server.name}</span>
      </nav>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-white">
              {server.name}
            </h1>
            <StatusBadge intent={server.mode === McpServerModeENUM.ALL_EXCEPT ? 'warning' : 'neutral'}>
              {t(`mode.${server.mode}`)}
            </StatusBadge>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
            <span>
              {t('card.slugLabel')}:{' '}
              <code className="rounded bg-zinc-100 px-1.5 py-0.5 text-purple-700 dark:bg-zinc-800 dark:text-purple-400">
                {server.slug}
              </code>
            </span>
            <span className="flex items-center gap-1">
              <code className="rounded bg-zinc-100 px-1.5 py-0.5 dark:bg-zinc-800">
                {canonicalUrlFor(server)}
              </code>
              <CancelButton
                type="button"
                onClick={() => void handleCopy()}
                aria-label={t('card.copyAriaLabel')}
                className="text-xs text-blue-600"
              >
                {copied ? t('card.copied') : t('card.copy')}
              </CancelButton>
            </span>
          </div>
        </div>

        <Switch
          checked={server.isEnabled}
          onChange={handleToggleEnabled}
          aria-label={t('card.enabledAria', { name: server.name })}
          disabled={!canManage}
        />
      </div>

      <Tabs selectedIndex={selectedIndex} onChange={changeTab}>
        <TabList>
          <Tab>{t('detail.tab.flows')}</Tab>
          <Tab>{t('detail.tab.clients')}</Tab>
          <Tab>{t('detail.tab.connection')}</Tab>
          <Tab>{t('detail.tab.settings')}</Tab>
        </TabList>
        <TabPanels>
          <TabPanel>
            <EditsOf query={query}><FlowsTab orgId={orgId} server={server} canManage={canManage} /></EditsOf>
          </TabPanel>
          <TabPanel>
            <ClientsTab orgId={orgId} server={server} canManage={canManage} />
          </TabPanel>
          <TabPanel>
            <ConnectionTab server={server} />
          </TabPanel>
          <TabPanel>
            <EditsOf query={query}><SettingsTab orgId={orgId} server={server} canManage={canManage} /></EditsOf>
          </TabPanel>
        </TabPanels>
      </Tabs>
    </div>
  );
}
