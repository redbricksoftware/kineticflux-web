import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { CreditVelocityCapsForm } from './CreditVelocityCapsForm';

vi.mock('@/api/credits/useCreditPolicy', () => ({
  useCreditPolicy: vi.fn(),
  useUpdateCreditPolicy: vi.fn(),
}));
vi.mock('@/auth/authStore', () => ({ useAuthStore: vi.fn() }));
vi.mock('@/stores/alertStore', () => ({ useAlertStore: vi.fn() }));

const creditPolicyApi = await import('@/api/credits/useCreditPolicy');
const authMod = await import('@/auth/authStore');
const alertMod = await import('@/stores/alertStore');
const mocks = {
  useCreditPolicy: creditPolicyApi.useCreditPolicy as unknown as Mock,
  useUpdateCreditPolicy: creditPolicyApi.useUpdateCreditPolicy as unknown as Mock,
  useAuthStore: authMod.useAuthStore as unknown as Mock,
  useAlertStore: alertMod.useAlertStore as unknown as Mock,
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
  dailyWarningCredits: null,
  dailyCutoffCredits: null,
  weeklyWarningCredits: null,
  weeklyCutoffCredits: null,
};

function mockAuth(hasPermission: (orgId: string | null, perm: string) => boolean) {
  mocks.useAuthStore.mockImplementation(
    (selector: (s: { hasPermission: typeof hasPermission }) => unknown) => selector({ hasPermission }),
  );
}

let mutate: Mock;

describe('CreditVelocityCapsForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mutate = vi.fn();
    mocks.useCreditPolicy.mockReturnValue({ data: POLICY, isLoading: false, isError: false, refetch: vi.fn() });
    mocks.useUpdateCreditPolicy.mockReturnValue({ mutate, isPending: false, isSuccess: false });
    mocks.useAlertStore.mockImplementation((selector: (s: { push: Mock }) => unknown) =>
      selector({ push: vi.fn() }),
    );
    mockAuth((_orgId, perm) => perm === PermissionENUM.ORG_BUDGET_MANAGE);
  });

  it('renders the four credit-denominated cap fields', () => {
    render(<CreditVelocityCapsForm orgId="org-1" />);
    expect(screen.getByLabelText(/daily — warn at/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/daily — cut off at/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/weekly — warn at/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/weekly — cut off at/i)).toBeInTheDocument();
    // Negative control for the re-denomination: no cents anywhere.
    expect(screen.queryByText(/cents/i)).not.toBeInTheDocument();
  });

  it('hydrates from the existing policy', () => {
    mocks.useCreditPolicy.mockReturnValue({
      data: { ...POLICY, dailyWarningCredits: '80', dailyCutoffCredits: '100' },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    render(<CreditVelocityCapsForm orgId="org-1" />);
    expect(screen.getByLabelText(/daily — warn at/i)).toHaveValue(80);
    expect(screen.getByLabelText(/daily — cut off at/i)).toHaveValue(100);
  });

  // The whole point of the form: these four fields go through the ORG-SCOPED
  // PATCH's non-platform-admin arm. Sending any of the six
  // PLATFORM_ONLY_CREDIT_POLICY_FIELDS alongside them would 403 the request for
  // exactly the ORG_BUDGET_MANAGE callers this form exists for.
  it('submits only the four velocity fields through the org PATCH', async () => {
    const user = userEvent.setup();
    render(<CreditVelocityCapsForm orgId="org-1" />);

    await user.type(screen.getByLabelText(/daily — warn at/i), '80');
    await user.type(screen.getByLabelText(/daily — cut off at/i), '100');
    await user.type(screen.getByLabelText(/weekly — warn at/i), '400');
    await user.type(screen.getByLabelText(/weekly — cut off at/i), '500');
    await user.click(screen.getByRole('button', { name: /save/i }));

    expect(mutate).toHaveBeenCalledTimes(1);
    const body = mutate.mock.calls[0]![0] as Record<string, unknown>;
    expect(body).toEqual({
      dailyWarningCredits: '80',
      dailyCutoffCredits: '100',
      weeklyWarningCredits: '400',
      weeklyCutoffCredits: '500',
    });
    for (const platformOnly of [
      'billingMode',
      'billingPeriod',
      'allotmentCredits',
      'overageCapCredits',
      'rolloverPercent',
      'negotiatedOverageRateMicroCents',
      'thresholdPercents',
    ]) {
      expect(body).not.toHaveProperty(platformOnly);
    }
  });

  it('clears a window by sending null for both of its fields', async () => {
    mocks.useCreditPolicy.mockReturnValue({
      data: { ...POLICY, dailyWarningCredits: '80', dailyCutoffCredits: '100' },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    const user = userEvent.setup();
    render(<CreditVelocityCapsForm orgId="org-1" />);

    await user.clear(screen.getByLabelText(/daily — warn at/i));
    await user.clear(screen.getByLabelText(/daily — cut off at/i));
    await user.click(screen.getByRole('button', { name: /save/i }));

    expect(mutate.mock.calls[0]![0]).toMatchObject({
      dailyWarningCredits: null,
      dailyCutoffCredits: null,
    });
  });

  it('keeps what is being typed when the policy is fetched again, and follows it once that is saved', async () => {
    mutate.mockImplementation((_body: unknown, o?: { onSuccess?: () => void }) => o?.onSuccess?.());
    const answer = (caps: object) =>
      mocks.useCreditPolicy.mockReturnValue({ data: { ...POLICY, ...caps }, isLoading: false, isError: false, refetch: vi.fn() });
    const user = userEvent.setup();
    const { rerender } = render(<CreditVelocityCapsForm orgId="org-1" />);
    await user.type(screen.getByLabelText(/daily — warn at/i), '80');
    answer({ dailyCutoffCredits: '100' });
    rerender(<CreditVelocityCapsForm orgId="org-1" />);
    await waitFor(() => expect(screen.getByLabelText(/daily — cut off at/i)).toHaveValue(100));
    expect(screen.getByLabelText(/daily — warn at/i)).toHaveValue(80);
    await user.click(screen.getByRole('button', { name: /save/i }));
    answer({ dailyWarningCredits: '70', dailyCutoffCredits: '100' });
    rerender(<CreditVelocityCapsForm orgId="org-1" />);
    await waitFor(() => expect(screen.getByLabelText(/daily — warn at/i)).toHaveValue(70));
  });

  it('rejects a warning without its cutoff', async () => {
    const user = userEvent.setup();
    render(<CreditVelocityCapsForm orgId="org-1" />);
    await user.type(screen.getByLabelText(/daily — warn at/i), '80');
    await user.click(screen.getByRole('button', { name: /save/i }));
    expect(await screen.findByText(/set both warning and cutoff/i)).toBeInTheDocument();
    expect(mutate).not.toHaveBeenCalled();
  });

  it('rejects a warning above its cutoff', async () => {
    const user = userEvent.setup();
    render(<CreditVelocityCapsForm orgId="org-1" />);
    await user.type(screen.getByLabelText(/weekly — warn at/i), '900');
    await user.type(screen.getByLabelText(/weekly — cut off at/i), '500');
    await user.click(screen.getByRole('button', { name: /save/i }));
    expect(await screen.findByText(/must be less than or equal to cutoff/i)).toBeInTheDocument();
    expect(mutate).not.toHaveBeenCalled();
  });

  // The route gate is BILLING_MANAGE, but the endpoint wants ORG_BUDGET_MANAGE —
  // a user can hold the former without the latter and must not get an
  // enabled form that 403s on save.
  it('is read-only for a BILLING_MANAGE user without ORG_BUDGET_MANAGE', () => {
    mockAuth((_orgId, perm) => perm === PermissionENUM.BILLING_MANAGE);
    render(<CreditVelocityCapsForm orgId="org-1" />);
    expect(screen.getByLabelText(/daily — cut off at/i)).toBeDisabled();
    expect(screen.queryByRole('button', { name: /save/i })).not.toBeInTheDocument();
    expect(screen.getByText(/requires the organization budget manage permission/i)).toBeInTheDocument();
  });

  it('is editable for a PLATFORM_ADMIN', () => {
    mockAuth((_orgId, perm) => perm === PermissionENUM.PLATFORM_ADMIN);
    render(<CreditVelocityCapsForm orgId="org-1" />);
    expect(screen.getByLabelText(/daily — cut off at/i)).toBeEnabled();
    expect(screen.getByRole('button', { name: /save/i })).toBeInTheDocument();
  });
});
