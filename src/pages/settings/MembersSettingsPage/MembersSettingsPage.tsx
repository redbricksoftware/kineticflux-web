import { useTranslation } from 'react-i18next';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { PageHeader } from '@/components/ui';
import { MembersTab } from '@/pages/admin/OrganizationDetailPage/MembersTab';

export function MembersSettingsPage() {
  const { t } = useTranslation('settings');
  const orgId = useActiveOrgId() ?? '';

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('members.page.title')}
        description={t('members.page.description')}
      />
      {orgId ? <MembersTab orgId={orgId} invitationMode /> : null}
    </div>
  );
}
