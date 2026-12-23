import { useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  Tabs,
  TabList,
  Tab,
  TabPanels,
  TabPanel,
  StatusBadge,
  AppLink,
  LoadFailed,
  RefreshFailed,
  EditsOf,
} from '@/components/ui';
import { useGetOrg } from '@/api/organizations/useGetOrg';
import { SettingsTab } from './SettingsTab';
import { MembersTab } from './MembersTab';
import { VaultAdminTab } from './VaultAdminTab';
import { CreditsCard } from './CreditsCard';

const TAB_VALUES = ['settings', 'members', 'vault', 'credits'] as const;
type TabValue = (typeof TAB_VALUES)[number];

function isTabValue(s: string | null): s is TabValue {
  return s === 'settings' || s === 'members' || s === 'vault' || s === 'credits';
}

export function OrganizationDetailPage() {
  const { t } = useTranslation('admin');
  const { orgId } = useParams<{ orgId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: TabValue = isTabValue(searchParams.get('tab')) ? (searchParams.get('tab') as TabValue) : 'settings';
  const selectedIndex = TAB_VALUES.indexOf(tab);

  const query = useGetOrg(orgId);
  const { data: org, isLoading } = query;

  function changeTab(index: number) {
    const next = TAB_VALUES[index];
    if (!next) return;
    const sp = new URLSearchParams(searchParams);
    sp.set('tab', next);
    setSearchParams(sp, { replace: true });
  }

  if (isLoading) {
    return <div className="p-6 text-sm text-muted-fg">{t('orgDetail.loading')}</div>;
  }
  if (!org || !orgId) {
    return (
      <div className="space-y-4 p-6">
        <AppLink href="/admin/organizations">
          {t('orgDetail.backToOrgs')}
        </AppLink>
        <LoadFailed query={query} title={t('orgDetail.couldNotLoad')} />
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6">
      <RefreshFailed query={query} />
      <nav className="text-xs text-muted-fg">
        <AppLink href="/admin/organizations">
          {t('organizations.page.title')}
        </AppLink>
        <span className="mx-1">/</span>
        <span className="text-fg">{org.name}</span>
      </nav>

      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight text-fg">{org.name}</h1>
        <StatusBadge intent={org.isActive ? 'success' : 'neutral'}>
          {org.isActive ? t('orgDetail.status.active') : t('orgDetail.status.inactive')}
        </StatusBadge>
        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-fg">
          {org.slug}
        </code>
      </div>

      <Tabs selectedIndex={selectedIndex} onChange={changeTab}>
        <TabList>
          <Tab>{t('orgDetail.tab.settings')}</Tab>
          <Tab>{t('orgDetail.tab.members')}</Tab>
          <Tab>{t('orgDetail.tab.vault')}</Tab>
          <Tab>{t('orgDetail.tab.credits')}</Tab>
        </TabList>
        <TabPanels>
          <TabPanel>
            <EditsOf query={query}><SettingsTab orgId={orgId} /></EditsOf>
          </TabPanel>
          <TabPanel>
            <MembersTab orgId={orgId} />
          </TabPanel>
          <TabPanel>
            <VaultAdminTab />
          </TabPanel>
          <TabPanel>
            <CreditsCard orgId={orgId} />
          </TabPanel>
        </TabPanels>
      </Tabs>
    </div>
  );
}
