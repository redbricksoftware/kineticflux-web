import { Link, useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useGetOrg } from '@/api/organizations/useGetOrg';
import { SettingsTab } from './SettingsTab';
import { MembersTab } from './MembersTab';
import { VaultAdminTab } from './VaultAdminTab';

type TabValue = 'settings' | 'members' | 'vault';

function isTabValue(s: string | null): s is TabValue {
  return s === 'settings' || s === 'members' || s === 'vault';
}

export function OrganizationDetailPage() {
  const { t } = useTranslation('admin');
  const { orgId } = useParams<{ orgId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: TabValue = isTabValue(searchParams.get('tab')) ? (searchParams.get('tab') as TabValue) : 'settings';

  const { data: org, isLoading, isError } = useGetOrg(orgId);

  function changeTab(next: string) {
    if (!isTabValue(next)) return;
    const sp = new URLSearchParams(searchParams);
    sp.set('tab', next);
    setSearchParams(sp, { replace: true });
  }

  if (isLoading) {
    return <div className="p-6 text-sm text-muted-fg">{t('orgDetail.loading')}</div>;
  }
  if (isError || !org || !orgId) {
    return (
      <div className="space-y-4 p-6">
        <Link to="/admin/organizations" className="text-sm text-muted-fg hover:text-fg">
          {t('orgDetail.backToOrgs')}
        </Link>
        <p className="text-sm text-muted-fg">{t('orgDetail.couldNotLoad')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6">
      <nav className="text-xs text-muted-fg">
        <Link to="/admin/organizations" className="hover:text-fg">
          {t('organizations.page.title')}
        </Link>
        <span className="mx-1">/</span>
        <span className="text-fg">{org.name}</span>
      </nav>

      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight text-fg">{org.name}</h1>
        <span
          className={
            org.isActive
              ? 'inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-900 ring-1 ring-inset ring-emerald-200'
              : 'inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-fg ring-1 ring-inset ring-border'
          }
        >
          {org.isActive ? t('orgDetail.status.active') : t('orgDetail.status.inactive')}
        </span>
        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-fg">
          {org.slug}
        </code>
      </div>

      <Tabs value={tab} onValueChange={changeTab}>
        <TabsList>
          <TabsTrigger value="settings">{t('orgDetail.tab.settings')}</TabsTrigger>
          <TabsTrigger value="members">{t('orgDetail.tab.members')}</TabsTrigger>
          <TabsTrigger value="vault">{t('orgDetail.tab.vault')}</TabsTrigger>
        </TabsList>
        <TabsContent value="settings">
          <SettingsTab orgId={orgId} />
        </TabsContent>
        <TabsContent value="members">
          <MembersTab orgId={orgId} />
        </TabsContent>
        <TabsContent value="vault">
          <VaultAdminTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
