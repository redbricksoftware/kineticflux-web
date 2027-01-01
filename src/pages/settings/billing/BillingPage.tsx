import type { ComponentProps } from 'react';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { PlanKeyENUM } from '@kineticflux/shared-dto/enums/planKey.enum';
import { SubscriptionStatusENUM } from '@kineticflux/shared-dto/enums/subscriptionStatus.enum';
import { isBillingNotConfiguredError } from '@/lib/httpError';
import { useBillingSubscription } from '@/api/billing/useBilling';
import { BillingStatusBanner } from './BillingStatusBanner';
import { TopUpButton } from './TopUpButton';
import { ManageBillingButton } from './ManageBillingButton';
import { InvoiceHistory } from './InvoiceHistory';
import { EnterpriseTerms } from './EnterpriseTerms';
import { CreditBalanceSummary } from './CreditBalanceSummary';
import { CreditPolicyForm } from './CreditPolicyForm';
import { CreditVelocityCapsForm } from './CreditVelocityCapsForm';
import { PageHeader, Section, Text, StatusBadge, LoadingState, ErrorState, SecondaryButton, RefreshFailed } from '@/components/ui';

type StatusBadgeIntent = NonNullable<ComponentProps<typeof StatusBadge>['intent']>;

const STATUS_INTENT: Record<SubscriptionStatusENUM, StatusBadgeIntent> = {
  [SubscriptionStatusENUM.TRIALING]: 'info',
  [SubscriptionStatusENUM.ACTIVE]: 'success',
  [SubscriptionStatusENUM.PAST_DUE]: 'warning',
  [SubscriptionStatusENUM.GRACE]: 'warning',
  [SubscriptionStatusENUM.SUSPENDED]: 'danger',
  [SubscriptionStatusENUM.CANCELED]: 'neutral',
};

/**
 * Org Billing settings page (Flux Credit Core Workstream C, Task 16) — plan +
 * subscription status, trial/grace/suspension banners, top-up + Stripe
 * Portal actions, invoice history, and read-only Enterprise terms. Gated by
 * `BILLING_MANAGE` at the route level (see `app/routes.tsx`), same pattern as
 * every other permission-scoped settings page.
 *
 * FLUX-UX-2 ruling #11 re-cut the two tabs by ownership. Usage answers "what
 * did we spend?" and keeps the sole `CreditMeter`; this page answers "what are
 * our terms, and how do we pay?" and therefore also owns `CreditPolicyForm`
 * (moved off Usage, where its PLATFORM_ADMIN-only fields rendered to every org
 * member) and the credit-denominated velocity caps that replace the retired
 * cents `OrgBudgetSettingsForm`. The full second `CreditMeter` this page used
 * to embed is reduced to `CreditBalanceSummary`, a one-line balance linking
 * back to Usage.
 */
export function BillingPage() {
  const { orgId = '' } = useParams<{ orgId: string }>();
  const { t } = useTranslation('settings');
  const sub = useBillingSubscription(orgId);

  if (sub.isPending) {
    return <LoadingState label={t('state.loading')} />;
  }

  if (sub.isError && !sub.data) {
    if (isBillingNotConfiguredError(sub.error)) {
      return (
        <div className="max-w-3xl space-y-6">
          <PageHeader title={t('billing.page.title')} description={t('billing.page.description')} />
          <Section title={t('billing.unavailable.title')}>
            <Text>{t('billing.unavailable.body')}</Text>
          </Section>
        </div>
      );
    }
    return (
      <ErrorState
        title={t('state.networkError')}
        action={
          <SecondaryButton type="button" onClick={() => void sub.refetch()}>
            {t('state.retry')}
          </SecondaryButton>
        }
      />
    );
  }

  const subscription = sub.data;
  if (!subscription) return null;

  const isSuspended = subscription.status === SubscriptionStatusENUM.SUSPENDED;

  return (
    <div className="max-w-3xl space-y-8">
      <PageHeader title={t('billing.page.title')} description={t('billing.page.description')} />
      <RefreshFailed query={sub} />

      <BillingStatusBanner subscription={subscription} />

      <Section title={t('billing.plan.title')}>
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-zinc-950/10 p-4 dark:border-white/10">
          <div className="flex items-center gap-3">
            <Text className="text-lg font-medium">{t(`billing.plan.name.${subscription.planKey}`)}</Text>
            <StatusBadge intent={STATUS_INTENT[subscription.status]}>
              {t(`billing.status.${subscription.status}`)}
            </StatusBadge>
          </div>
          <div className="flex items-center gap-2">
            <TopUpButton orgId={orgId} disabled={isSuspended} />
            <ManageBillingButton orgId={orgId} />
          </div>
        </div>
        {isSuspended && (
          <Text className="mt-2 text-sm text-red-600 dark:text-red-400">{t('billing.topUp.disabledSuspended')}</Text>
        )}
      </Section>

      <CreditBalanceSummary orgId={orgId} />

      {subscription.planKey === PlanKeyENUM.ENTERPRISE && subscription.enterpriseTerms && (
        <EnterpriseTerms terms={subscription.enterpriseTerms} />
      )}

      <CreditPolicyForm key={`policy-${orgId}`} orgId={orgId} />

      <CreditVelocityCapsForm key={`caps-${orgId}`} orgId={orgId} />

      <InvoiceHistory orgId={orgId} />
    </div>
  );
}
