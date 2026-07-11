import { useTranslation } from 'react-i18next';
import type { SubscriptionDTO } from '@kineticflux/shared-dto/billing/subscription.dto';
import i18n from '@/i18n';
import { Section, Text, DescriptionList, DescriptionTerm, DescriptionDetails } from '@/components/ui';

type EnterpriseTermsValue = NonNullable<SubscriptionDTO['enterpriseTerms']>;

export interface EnterpriseTermsProps {
  terms: EnterpriseTermsValue;
}

/** Whole-number bigint-string -> locale-formatted integer (same approach as
 * `CreditMeter.formatCredits` — `Intl.NumberFormat` takes a BigInt directly,
 * so large credit/rate values never round-trip through `Number`). */
function formatWholeNumber(value: string, locale = i18n.language || 'en'): string {
  return new Intl.NumberFormat(locale).format(BigInt(value));
}

/**
 * Read-only display of an Enterprise org's negotiated billing terms — platform
 * admins edit these via the admin console (Task 15); an org's own Billing page
 * only ever renders them, never a form. Field labels reuse the already
 * i18n-parity-checked `credits.policy.field.*` / `credits.policy.billingPeriod.*`
 * keys `CreditPolicyForm` uses for the identical underlying values.
 */
export function EnterpriseTerms({ terms }: EnterpriseTermsProps) {
  const { t } = useTranslation('settings');
  return (
    <Section title={t('billing.enterprise.title')}>
      <DescriptionList>
        <DescriptionTerm>{t('credits.policy.field.allotmentCredits')}</DescriptionTerm>
        <DescriptionDetails>{formatWholeNumber(terms.allotmentCredits)}</DescriptionDetails>

        <DescriptionTerm>{t('credits.policy.field.billingPeriod')}</DescriptionTerm>
        <DescriptionDetails>{t(`credits.policy.billingPeriod.${terms.billingPeriod}`)}</DescriptionDetails>

        <DescriptionTerm>{t('credits.policy.field.overageCapCredits')}</DescriptionTerm>
        <DescriptionDetails>
          {terms.overageCapCredits ? formatWholeNumber(terms.overageCapCredits) : t('billing.enterprise.noCap')}
        </DescriptionDetails>

        <DescriptionTerm>{t('credits.policy.field.negotiatedOverageRateMicroCents')}</DescriptionTerm>
        <DescriptionDetails>
          {terms.negotiatedOverageRateMicroCents
            ? formatWholeNumber(terms.negotiatedOverageRateMicroCents)
            : t('billing.enterprise.notSet')}
        </DescriptionDetails>

        <DescriptionTerm>{t('credits.policy.field.rolloverPercent')}</DescriptionTerm>
        <DescriptionDetails>{t('billing.enterprise.percentValue', { pct: terms.rolloverPercent })}</DescriptionDetails>
      </DescriptionList>
      <Text className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">{t('billing.enterprise.readOnlyHint')}</Text>
    </Section>
  );
}
