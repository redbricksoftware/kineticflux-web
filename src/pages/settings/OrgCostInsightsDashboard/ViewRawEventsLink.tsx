import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { AppLink } from '@/components/ui';

export function ViewRawEventsLink() {
  const { t } = useTranslation('settings');
  const { orgId } = useParams<{ orgId: string }>();
  const to = orgId
    ? `/organizations/${orgId}/settings/usage/raw`
    : '/settings/usage/raw';
  return (
    <AppLink href={to} className="text-xs">
      {t('usage.dashboard.viewRawEvents')}
    </AppLink>
  );
}
