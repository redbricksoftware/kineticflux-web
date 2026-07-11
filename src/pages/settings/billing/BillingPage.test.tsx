import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { SubscriptionDTO } from '@kineticflux/shared-dto/billing/subscription.dto';
import { PlanKeyENUM } from '@kineticflux/shared-dto/enums/planKey.enum';
import { SubscriptionStatusENUM } from '@kineticflux/shared-dto/enums/subscriptionStatus.enum';
import { BillingPage } from './BillingPage';

vi.mock('@/api/billing/useBilling', () => ({
  useBillingSubscription: vi.fn(),
  useTopUpSession: vi.fn(),
  useManageBillingPortal: vi.fn(),
  useBillingInvoices: vi.fn(),
}));

// D's live credit meter is embedded, not owned by this task — stub it so
// BillingPage's own tests don't depend on CreditMeter's separately-tested
// internals (its own hooks aren't mocked here).
vi.mock('@/pages/settings/CreditMeter', () => ({
  CreditMeter: ({ orgId }: { orgId: string }) => <div data-testid="credit-meter-stub">{orgId}</div>,
}));

vi.mock('@/stores/alertStore', () => ({
  useAlertStore: vi.fn(),
}));

const billingApi = await import('@/api/billing/useBilling');
const alertMod = await import('@/stores/alertStore');

const mocks = {
  useBillingSubscription: billingApi.useBillingSubscription as unknown as Mock,
  useTopUpSession: billingApi.useTopUpSession as unknown as Mock,
  useManageBillingPortal: billingApi.useManageBillingPortal as unknown as Mock,
  useBillingInvoices: billingApi.useBillingInvoices as unknown as Mock,
  useAlertStore: alertMod.useAlertStore as unknown as Mock,
};

const baseSubscription: SubscriptionDTO = {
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

function wrap(orgId = 'org-1') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[`/organizations/${orgId}/settings/billing`]}>
        <Routes>
          <Route path="/organizations/:orgId/settings/billing" element={<BillingPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const pushAlert = vi.fn();

describe('BillingPage', () => {
  const originalLocation = window.location;
  let assignMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    assignMock = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLocation, assign: assignMock },
    });
    mocks.useAlertStore.mockImplementation((selector: (s: { push: Mock }) => unknown) =>
      selector({ push: pushAlert }),
    );
    mocks.useBillingInvoices.mockReturnValue({
      isPending: false,
      isError: false,
      data: { pages: [{ items: [], nextCursor: null }] },
      hasNextPage: false,
    });
    mocks.useTopUpSession.mockReturnValue({ mutateAsync: vi.fn().mockResolvedValue({ url: 'https://checkout.stripe.com/x' }), isPending: false });
    mocks.useManageBillingPortal.mockReturnValue({ mutateAsync: vi.fn().mockResolvedValue({ url: 'https://billing.stripe.com/y' }), isPending: false });
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
    vi.restoreAllMocks();
  });

  it('ACTIVE/TEAM: shows the plan name and a working Top-up button that redirects', async () => {
    mocks.useBillingSubscription.mockReturnValue({ isPending: false, isError: false, data: baseSubscription });
    const user = userEvent.setup();

    render(wrap());

    expect(screen.getByText(/^team$/i)).toBeInTheDocument();
    const topUp = screen.getByRole('button', { name: /buy more credits/i });
    expect(topUp).toBeEnabled();

    await user.click(topUp);
    expect(assignMock).toHaveBeenCalledWith('https://checkout.stripe.com/x');
  });

  it('GRACE: renders the grace banner', () => {
    mocks.useBillingSubscription.mockReturnValue({
      isPending: false,
      isError: false,
      data: { ...baseSubscription, status: SubscriptionStatusENUM.GRACE, graceEndsAt: new Date(Date.now() + 2 * 86_400_000).toISOString() },
    });
    render(wrap());
    expect(screen.getByRole('alert')).toHaveTextContent(/suspended in 2 days/i);
  });

  it('SUSPENDED: renders the suspended banner and disables the top-up action', () => {
    mocks.useBillingSubscription.mockReturnValue({
      isPending: false,
      isError: false,
      data: { ...baseSubscription, status: SubscriptionStatusENUM.SUSPENDED },
    });
    render(wrap());

    expect(screen.getByRole('alert')).toHaveTextContent(/subscription is suspended/i);
    expect(screen.getByRole('button', { name: /buy more credits/i })).toBeDisabled();
    expect(screen.getByText(/resolve your suspended billing/i)).toBeInTheDocument();
  });

  it('ENTERPRISE: renders read-only terms with no editable inputs', () => {
    mocks.useBillingSubscription.mockReturnValue({
      isPending: false,
      isError: false,
      data: {
        ...baseSubscription,
        planKey: PlanKeyENUM.ENTERPRISE,
        enterpriseTerms: {
          allotmentCredits: '2000000',
          billingPeriod: 'QUARTERLY',
          overageCapCredits: null,
          negotiatedOverageRateMicroCents: null,
          rolloverPercent: 10,
        },
      },
    });
    render(wrap());

    expect(screen.getByText(/^enterprise$/i)).toBeInTheDocument();
    expect(screen.getByText(/enterprise terms/i)).toBeInTheDocument();
    expect(screen.getByText('2,000,000')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
  });

  it('renders a loading state while the subscription query is pending', () => {
    mocks.useBillingSubscription.mockReturnValue({ isPending: true, isError: false, data: undefined });
    render(wrap());
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('renders an ErrorState with retry when the subscription query errors', async () => {
    const refetch = vi.fn();
    mocks.useBillingSubscription.mockReturnValue({ isPending: false, isError: true, data: undefined, refetch });
    render(wrap());
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: /retry/i }));
    expect(refetch).toHaveBeenCalled();
  });
});
