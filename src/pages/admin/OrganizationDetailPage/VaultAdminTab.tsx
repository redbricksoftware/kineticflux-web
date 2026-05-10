import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { VaultSettingsCard } from '@/pages/settings/VaultSettingsPage/VaultSettingsCard';

export function VaultAdminTab() {
  const { orgId = '' } = useParams<{ orgId: string }>();
  const { t } = useTranslation('vault');
  return <VaultSettingsCard orgId={orgId} initializeBlockedReason={t('smoke.adminInitDeclined')} />;
}
