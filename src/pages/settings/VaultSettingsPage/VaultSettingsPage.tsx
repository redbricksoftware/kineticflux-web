import { useParams } from 'react-router';
import { VaultSettingsCard } from './VaultSettingsCard';

export function VaultSettingsPage() {
  const { orgId = '' } = useParams<{ orgId: string }>();
  return <VaultSettingsCard orgId={orgId} />;
}
