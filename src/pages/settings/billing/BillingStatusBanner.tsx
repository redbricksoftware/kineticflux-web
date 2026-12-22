import { useTranslation } from 'react-i18next';
import type { SubscriptionDTO } from '@kineticflux/shared-dto/billing/subscription.dto';
import { SubscriptionStatusENUM } from '@kineticflux/shared-dto/enums/subscriptionStatus.enum';
import { formatShortDate } from '@/lib/spendProjection';
import { Banner } from '@/components/ui';

export interface BillingStatusBannerProps {
  subscription: SubscriptionDTO;
}

const MS_PER_DAY = 86_400_000;

/** Whole days from now until `iso`, floored at 0 (never a negative countdown). */
function daysUntil(iso: string, now = new Date()): number {
  return Math.max(0, Math.ceil((new Date(iso).getTime() - now.getTime()) / MS_PER_DAY));
}

/**
 * Trial/grace/suspension (+ cancellation) banners keyed off
 * `SubscriptionDTO.status`, mirroring the lifecycle transitions in
 * token-svc's `SubscriptionLifecycleService` (ACTIVE -> PAST_DUE -> GRACE ->
 * SUSPENDED, with TRIALING/CANCELED as the other two reachable states).
 * Renders nothing for a plain ACTIVE subscription with no pending cancel.
 */
export function BillingStatusBanner({ subscription }: BillingStatusBannerProps) {
  const { t } = useTranslation('settings');
  const { status, trialEndsAt, graceEndsAt, currentPeriodEnd, cancelAtPeriodEnd, canceledAt } = subscription;

  if (status === SubscriptionStatusENUM.TRIALING) {
    return (
      <Banner intent="info">
        {trialEndsAt
          ? t('billing.banner.trialing', { count: daysUntil(trialEndsAt) })
          : t('billing.banner.trialingUnknown')}{' '}
        {t('billing.banner.trialCreditsOnce')}
      </Banner>
    );
  }

  if (status === SubscriptionStatusENUM.PAST_DUE) {
    return (
      <Banner intent="warning" role="alert">
        {t('billing.banner.pastDue')}
      </Banner>
    );
  }

  if (status === SubscriptionStatusENUM.GRACE) {
    return (
      <Banner intent="warning" role="alert">
        {graceEndsAt ? t('billing.banner.grace', { count: daysUntil(graceEndsAt) }) : t('billing.banner.graceUnknown')}
      </Banner>
    );
  }

  if (status === SubscriptionStatusENUM.SUSPENDED) {
    return (
      <Banner intent="danger" role="alert">
        {t('billing.banner.suspended')}
      </Banner>
    );
  }

  if (status === SubscriptionStatusENUM.CANCELED) {
    return (
      <Banner intent="info">
        {canceledAt ? t('billing.banner.canceled', { date: formatShortDate(new Date(canceledAt)) }) : t('billing.banner.canceledUnknown')}{' '}
        {t('billing.banner.trialCreditsOnce')}
      </Banner>
    );
  }

  // ACTIVE with a pending end-of-period cancellation — the org can still use
  // the product but the subscription will not renew.
  if (cancelAtPeriodEnd && currentPeriodEnd) {
    return (
      <Banner intent="info">
        {t('billing.banner.cancelPending', { date: formatShortDate(new Date(currentPeriodEnd)) })}
      </Banner>
    );
  }

  return null;
}
