import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { AppLink, Text } from '@/components/ui';

export function ViewRawEventsLink() {
  const { t } = useTranslation('settings');
  const { orgId } = useParams<{ orgId: string }>();
  const to = orgId
    ? `/organizations/${orgId}/settings/usage/raw`
    : '/settings/usage/raw';
  // The raw-events page is the pre-credits USD console (token-svc-ui's
  // OrgUsageHistory over `usage_events`), so it shows LLM spend and nothing
  // else. Say so here rather than letting a reader carry the credit-denominated
  // dashboard's both-meters coverage across the link.
  return (
    <div className="inline-flex flex-col items-end gap-0.5">
      <AppLink href={to} className="text-xs">
        {t('usage.dashboard.viewRawEvents')}
      </AppLink>
      <Text className="text-xs">{t('usage.dashboard.llmOnlyNote')}</Text>
    </div>
  );
}
