import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ManageBillingButton } from './ManageBillingButton';

vi.mock('@/api/billing/useBilling', () => ({
  useManageBillingPortal: vi.fn(),
}));

vi.mock('@/stores/alertStore', () => ({
  useAlertStore: vi.fn(),
}));

const billingApi = await import('@/api/billing/useBilling');
const alertMod = await import('@/stores/alertStore');

const mocks = {
  useManageBillingPortal: billingApi.useManageBillingPortal as unknown as Mock,
  useAlertStore: alertMod.useAlertStore as unknown as Mock,
};

const pushAlert = vi.fn();

describe('ManageBillingButton', () => {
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
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
    vi.restoreAllMocks();
  });

  it('mints a portal session and redirects the browser to the returned url', async () => {
    const mutateAsync = vi.fn().mockResolvedValue({ url: 'https://billing.stripe.com/portal/xyz' });
    mocks.useManageBillingPortal.mockReturnValue({ mutateAsync, isPending: false });
    const user = userEvent.setup();

    render(<ManageBillingButton orgId="org-1" />);
    await user.click(screen.getByRole('button', { name: /manage billing/i }));

    expect(mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ returnUrl: expect.any(String) }));
    expect(assignMock).toHaveBeenCalledWith('https://billing.stripe.com/portal/xyz');
  });

  it('is disabled while the mutation is pending', () => {
    mocks.useManageBillingPortal.mockReturnValue({ mutateAsync: vi.fn(), isPending: true });
    render(<ManageBillingButton orgId="org-1" />);
    expect(screen.getByRole('button')).toBeDisabled();
  });

  it('shows an error toast and does not redirect when the mutation fails', async () => {
    const mutateAsync = vi.fn().mockRejectedValue(new Error('network down'));
    mocks.useManageBillingPortal.mockReturnValue({ mutateAsync, isPending: false });
    const user = userEvent.setup();

    render(<ManageBillingButton orgId="org-1" />);
    await user.click(screen.getByRole('button', { name: /manage billing/i }));

    expect(pushAlert).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error' }));
    expect(assignMock).not.toHaveBeenCalled();
  });
});
