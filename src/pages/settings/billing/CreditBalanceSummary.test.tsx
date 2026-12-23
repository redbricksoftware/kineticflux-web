import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { CreditBalanceSummary } from './CreditBalanceSummary';

vi.mock('@/api/credits/useCreditBalance', () => ({ useCreditBalance: vi.fn() }));

const creditsApi = await import('@/api/credits/useCreditBalance');
const useCreditBalance = creditsApi.useCreditBalance as unknown as Mock;

const VERDICT = {
  configured: true,
  allotmentCredits: '1000',
  grantedCredits: '1000',
  spentCredits: '250',
  remainingCredits: '750',
  effectiveLimitCredits: '1000',
};

function renderSummary() {
  return render(
    <MemoryRouter>
      <CreditBalanceSummary orgId="org-1" />
    </MemoryRouter>,
  );
}

describe('CreditBalanceSummary', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders a one-line balance with a link to Usage', () => {
    useCreditBalance.mockReturnValue({ data: VERDICT, isLoading: false, isError: false });
    renderSummary();
    expect(screen.getByText(/750 of 1,000 credits remaining/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /view usage/i })).toHaveAttribute(
      'href',
      '/organizations/org-1/settings/usage',
    );
  });

  // Billing must not grow a second meter back. The full CreditMeter's
  // progressbar and run-out projection stay on Usage.
  it('renders no progress bar or run-out projection', () => {
    useCreditBalance.mockReturnValue({ data: VERDICT, isLoading: false, isError: false });
    renderSummary();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.queryByText(/runs out|on track/i)).not.toBeInTheDocument();
  });

  it('renders nothing while loading, on error, or when credits are unconfigured', () => {
    for (const state of [
      { data: undefined, isLoading: true, isError: false },
      { data: undefined, isLoading: false, isError: true },
      { data: { ...VERDICT, configured: false }, isLoading: false, isError: false },
    ]) {
      useCreditBalance.mockReturnValue(state);
      const { container, unmount } = renderSummary();
      expect(container.textContent).toBe('');
      unmount();
    }
  });

  it('compares with all that was granted, top-ups included (web-057-04)', () => {
    useCreditBalance.mockReturnValue({ data: { ...VERDICT, grantedCredits: '6000', spentCredits: '0', remainingCredits: '6000' }, isLoading: false, isError: false });
    renderSummary();
    expect(screen.getByText(/6,000 of 6,000 credits remaining/i)).toBeInTheDocument();
  });

  it('renders exact balances beyond Number.MAX_SAFE_INTEGER credits', () => {
    useCreditBalance.mockReturnValue({
      data: { ...VERDICT, remainingCredits: '9007199254740993', grantedCredits: '9007199254740994' },
      isLoading: false,
      isError: false,
    });
    renderSummary();
    expect(screen.getByText(/9,007,199,254,740,993 of 9,007,199,254,740,994 credits/)).toBeInTheDocument();
  });
});
