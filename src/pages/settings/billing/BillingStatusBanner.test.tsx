import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { SubscriptionDTO } from '@kineticflux/shared-dto/billing/subscription.dto';
import { PlanKeyENUM } from '@kineticflux/shared-dto/enums/planKey.enum';
import { SubscriptionStatusENUM } from '@kineticflux/shared-dto/enums/subscriptionStatus.enum';
import { BillingStatusBanner } from './BillingStatusBanner';

const MS_PER_DAY = 86_400_000;

const base: SubscriptionDTO = {
  planKey: PlanKeyENUM.TEAM,
  status: SubscriptionStatusENUM.ACTIVE,
  trialEndsAt: null,
  graceEndsAt: null,
  canceledAt: null,
  cancelAtPeriodEnd: false,
  currentPeriodStart: null,
  currentPeriodEnd: null,
  enterpriseTerms: null,
};

function isoDaysFromNow(days: number): string {
  return new Date(Date.now() + days * MS_PER_DAY).toISOString();
}

describe('BillingStatusBanner', () => {
  it('renders nothing for a plain ACTIVE subscription', () => {
    const { container } = render(<BillingStatusBanner subscription={base} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders the trial countdown when TRIALING with a known trialEndsAt', () => {
    render(
      <BillingStatusBanner
        subscription={{ ...base, status: SubscriptionStatusENUM.TRIALING, trialEndsAt: isoDaysFromNow(5) }}
      />,
    );
    expect(screen.getByText(/trial ends in 5 days/i)).toBeInTheDocument();
  });

  it('renders a fallback message when TRIALING with no trialEndsAt', () => {
    render(<BillingStatusBanner subscription={{ ...base, status: SubscriptionStatusENUM.TRIALING }} />);
    expect(screen.getByText(/trial subscription/i)).toBeInTheDocument();
  });

  it.each([SubscriptionStatusENUM.TRIALING, SubscriptionStatusENUM.CANCELED])(
    'says that a second trial brings no new credits when %s (D38)',
    (status) => {
      render(<BillingStatusBanner subscription={{ ...base, status }} />);
      expect(screen.getByText(/a second trial brings no new credits/i)).toBeInTheDocument();
    },
  );

  it('renders an alert banner for PAST_DUE', () => {
    render(<BillingStatusBanner subscription={{ ...base, status: SubscriptionStatusENUM.PAST_DUE }} />);
    expect(screen.getByRole('alert')).toHaveTextContent(/last payment failed/i);
  });

  it('renders the grace countdown as an alert when GRACE with a known graceEndsAt', () => {
    render(
      <BillingStatusBanner
        subscription={{ ...base, status: SubscriptionStatusENUM.GRACE, graceEndsAt: isoDaysFromNow(3) }}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/suspended in 3 days/i);
  });

  it('renders a fallback grace message when GRACE with no graceEndsAt', () => {
    render(<BillingStatusBanner subscription={{ ...base, status: SubscriptionStatusENUM.GRACE }} />);
    expect(screen.getByRole('alert')).toHaveTextContent(/grace period/i);
  });

  it('renders the suspended banner as an alert', () => {
    render(<BillingStatusBanner subscription={{ ...base, status: SubscriptionStatusENUM.SUSPENDED }} />);
    expect(screen.getByRole('alert')).toHaveTextContent(/subscription is suspended/i);
    expect(screen.getByRole('alert')).toHaveTextContent(/flow runs are blocked/i);
  });

  it('renders the canceled banner with the cancellation date', () => {
    render(
      <BillingStatusBanner
        subscription={{ ...base, status: SubscriptionStatusENUM.CANCELED, canceledAt: '2026-06-01T00:00:00.000Z' }}
      />,
    );
    expect(screen.getByText(/canceled on/i)).toBeInTheDocument();
  });

  it('renders a pending-cancellation banner when ACTIVE with cancelAtPeriodEnd', () => {
    render(
      <BillingStatusBanner
        subscription={{
          ...base,
          status: SubscriptionStatusENUM.ACTIVE,
          cancelAtPeriodEnd: true,
          currentPeriodEnd: '2026-08-01T00:00:00.000Z',
        }}
      />,
    );
    expect(screen.getByText(/will end on/i)).toBeInTheDocument();
  });
});
