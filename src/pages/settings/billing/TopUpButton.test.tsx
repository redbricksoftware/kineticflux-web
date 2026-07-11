import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TopUpButton } from './TopUpButton';

vi.mock('@/api/billing/useBilling', () => ({
  useTopUpSession: vi.fn(),
}));

vi.mock('@/stores/alertStore', () => ({
  useAlertStore: vi.fn(),
}));

const billingApi = await import('@/api/billing/useBilling');
const alertMod = await import('@/stores/alertStore');

const mocks = {
  useTopUpSession: billingApi.useTopUpSession as unknown as Mock,
  useAlertStore: alertMod.useAlertStore as unknown as Mock,
};

const pushAlert = vi.fn();

describe('TopUpButton', () => {
  const originalLocation = window.location;
  let assignMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    assignMock = vi.fn();
    // jsdom's window.location.assign isn't configurable enough for vi.spyOn —
    // replace the whole location object for the test instead (same pattern as
    // StartImpersonationForm.test.tsx).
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

  it('mints a checkout session and redirects the browser to the returned url', async () => {
    const mutateAsync = vi.fn().mockResolvedValue({ url: 'https://checkout.stripe.com/session/abc' });
    mocks.useTopUpSession.mockReturnValue({ mutateAsync, isPending: false });
    const user = userEvent.setup();

    render(<TopUpButton orgId="org-1" />);
    await user.click(screen.getByRole('button', { name: /buy more credits/i }));

    expect(mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        successUrl: expect.stringContaining('billing=success'),
        cancelUrl: expect.stringContaining('billing=canceled'),
      }),
    );
    expect(assignMock).toHaveBeenCalledWith('https://checkout.stripe.com/session/abc');
  });

  it('is disabled when the disabled prop is set (e.g. SUSPENDED subscription)', () => {
    mocks.useTopUpSession.mockReturnValue({ mutateAsync: vi.fn(), isPending: false });
    render(<TopUpButton orgId="org-1" disabled />);
    expect(screen.getByRole('button', { name: /buy more credits/i })).toBeDisabled();
  });

  it('is disabled while the mutation is pending', () => {
    mocks.useTopUpSession.mockReturnValue({ mutateAsync: vi.fn(), isPending: true });
    render(<TopUpButton orgId="org-1" />);
    expect(screen.getByRole('button')).toBeDisabled();
  });

  it('shows an error toast and does not redirect when the mutation fails', async () => {
    const mutateAsync = vi.fn().mockRejectedValue(new Error('network down'));
    mocks.useTopUpSession.mockReturnValue({ mutateAsync, isPending: false });
    const user = userEvent.setup();

    render(<TopUpButton orgId="org-1" />);
    await user.click(screen.getByRole('button', { name: /buy more credits/i }));

    expect(pushAlert).toHaveBeenCalledWith(
      expect.objectContaining({ variant: 'error' }),
    );
    expect(assignMock).not.toHaveBeenCalled();
  });
});
