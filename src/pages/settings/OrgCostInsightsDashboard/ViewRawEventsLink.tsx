import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';

export function ViewRawEventsLink() {
  const { t } = useTranslation('settings');
  const { orgId } = useParams<{ orgId: string }>();
  const to = orgId
    ? `/organizations/${orgId}/settings/usage/raw`
    : '/settings/usage/raw';
  return (
    <Link to={to} className="text-xs text-primary underline">
      {t('usage.dashboard.viewRawEvents')}
    </Link>
  );
}
