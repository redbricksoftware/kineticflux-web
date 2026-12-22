import { useTranslation } from 'react-i18next';
import type { CreditPolicy } from '@/api/credits/useCreditPolicy';
import { Banner } from '@/components/ui';

/**
 * Says from when the shown billing terms apply, while a switch of the billing
 * period waits (D32, D37). The overage limit does not wait (D41).
 */
export function WaitingTermsNotice({ policy }: { policy: CreditPolicy }) {
  const { t, i18n } = useTranslation('settings');
  if (!policy.termsEffectiveAt) return null;
  // Billing periods start at midnight UTC: in local time that is a day early
  // for everyone west of Greenwich.
  const date = new Intl.DateTimeFormat(i18n.language || 'en', { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(policy.termsEffectiveAt),
  );
  return <Banner intent="info">{t('credits.policy.waiting', { date })}</Banner>;
}
