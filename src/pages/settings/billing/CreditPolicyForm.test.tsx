import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { CreditPolicyForm } from './CreditPolicyForm';

vi.mock('@/api/credits/useCreditPolicy', () => ({
  useCreditPolicy: vi.fn(),
  useUpdateCreditPolicy: vi.fn(),
}));
vi.mock('@/auth/authStore', () => ({ useAuthStore: vi.fn() }));

const creditPolicyApi = await import('@/api/credits/useCreditPolicy');
const authMod = await import('@/auth/authStore');
const mocks = {
  useCreditPolicy: creditPolicyApi.useCreditPolicy as unknown as Mock,
  useUpdateCreditPolicy: creditPolicyApi.useUpdateCreditPolicy as unknown as Mock,
  useAuthStore: authMod.useAuthStore as unknown as Mock,
};

const POLICY = {
  orgId: 'org-1',
  billingMode: 'PREPAID',
  billingPeriod: 'MONTHLY',
  allotmentCredits: '1000',
  overageCapCredits: null,
  rolloverPercent: 0,
  thresholdPercents: [50, 80],
  negotiatedOverageRateMicroCents: null,
};

function mockAuth(hasPermission: (orgId: string | null, perm: string) => boolean) {
  mocks.useAuthStore.mockImplementation(
    (selector: (s: { hasPermission: typeof hasPermission }) => unknown) => selector({ hasPermission }),
  );
}

describe('CreditPolicyForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.useCreditPolicy.mockReturnValue({ data: POLICY, isLoading: false, isError: false, refetch: vi.fn() });
    mocks.useUpdateCreditPolicy.mockReturnValue({ mutate: vi.fn(), isPending: false, isSuccess: false });
  });

  it('disables billingMode for a non-platform-admin', () => {
    mockAuth((_orgId, perm) => perm === PermissionENUM.ORG_BUDGET_MANAGE);
    render(<CreditPolicyForm orgId="org-1" />);
    expect(screen.getByLabelText(/billing mode/i)).toBeDisabled();
  });

  it('enables thresholdPercents for an ORG_BUDGET_MANAGE user', () => {
    mockAuth((_orgId, perm) => perm === PermissionENUM.ORG_BUDGET_MANAGE);
    render(<CreditPolicyForm orgId="org-1" />);
    expect(screen.getByLabelText(/alert thresholds/i)).toBeEnabled();
  });

  it('disables thresholdPercents for a user with neither permission', () => {
    mockAuth(() => false);
    render(<CreditPolicyForm orgId="org-1" />);
    expect(screen.getByLabelText(/alert thresholds/i)).toBeDisabled();
  });

  it('says from when the terms apply while a switch of the billing period waits, as a UTC date', () => {
    mockAuth(() => false);
    const show = (termsEffectiveAt: string | null) => {
      mocks.useCreditPolicy.mockReturnValue({
        data: { ...POLICY, billingPeriod: 'QUARTERLY', termsEffectiveAt },
        isLoading: false,
        isError: false,
        refetch: vi.fn(),
      });
      return render(<CreditPolicyForm orgId="org-1" />);
    };
    const { unmount } = show('2027-01-01T00:00:00.000Z');
    expect(screen.getByText(/terms shown here apply from January 1, 2027/i)).toBeInTheDocument();
    unmount();
    show(null);
    expect(screen.queryByText(/terms shown here apply from/i)).not.toBeInTheDocument();
  });

  it('keeps what is being typed when the policy is fetched again, and follows it otherwise', async () => {
    mockAuth(() => true);
    const mutate = vi.fn((_body: unknown, o?: { onSuccess?: () => void }) => o?.onSuccess?.());
    mocks.useUpdateCreditPolicy.mockReturnValue({ mutate, isPending: false });
    const answer = (data: object, isError = false) =>
      mocks.useCreditPolicy.mockReturnValue({ data: { ...POLICY, ...data }, isLoading: false, isError, refetch: vi.fn() });
    const { rerender } = render(<CreditPolicyForm orgId="org-1" />);
    const thresholds = screen.getByLabelText(/alert thresholds/i);
    await userEvent.clear(thresholds);
    await userEvent.type(thresholds, '60,90');

    answer({ allotmentCredits: '2000' });
    rerender(<CreditPolicyForm orgId="org-1" />);
    await waitFor(() => expect(screen.getByLabelText(/allotment/i)).toHaveValue('2000'));
    expect(thresholds).toHaveValue('60,90');

    answer({ allotmentCredits: '2000' }, true); // a failed refetch is no reason to take the form away
    rerender(<CreditPolicyForm orgId="org-1" />);
    expect(screen.getByLabelText(/alert thresholds/i)).toHaveValue('60,90');

    await userEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() => expect(mutate).toHaveBeenCalled());
    answer({ thresholdPercents: [60, 90] }); // saved: from now on it is what svc says
    rerender(<CreditPolicyForm orgId="org-1" />);
    await waitFor(() => expect(screen.getByLabelText(/alert thresholds/i)).toHaveValue('60, 90'));
  });

  it('enables billingMode for a PLATFORM_ADMIN', () => {
    mockAuth((_orgId, perm) => perm === PermissionENUM.PLATFORM_ADMIN);
    render(<CreditPolicyForm orgId="org-1" />);
    expect(screen.getByLabelText(/billing mode/i)).toBeEnabled();
    expect(screen.getByLabelText(/alert thresholds/i)).toBeEnabled();
  });
});
