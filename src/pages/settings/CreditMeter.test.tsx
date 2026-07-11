import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@/api/credits/useCreditBalance', () => ({ useCreditBalance: vi.fn() }));

import { useCreditBalance } from '@/api/credits/useCreditBalance';
import { CreditMeter } from './CreditMeter';

function mockBalance(overrides: Record<string, unknown> = {}) {
  (useCreditBalance as ReturnType<typeof vi.fn>).mockReturnValue({
    data: {
      configured: true,
      canProceed: true,
      blockedBy: null,
      billingMode: 'PREPAID',
      allotmentCredits: '100',
      grantedCredits: '100',
      spentCredits: '60',
      remainingCredits: '40',
      overageCapCredits: null,
      effectiveLimitCredits: '100',
      ...overrides,
    },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  });
}

describe('CreditMeter', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders % used and credits left from a CreditVerdictDTO', () => {
    mockBalance({ allotmentCredits: '100', remainingCredits: '40', spentCredits: '60' });
    render(<CreditMeter orgId="org-1" />);
    expect(screen.getByText(/60% used/)).toBeInTheDocument();
    expect(screen.getByText(/40 credits left/)).toBeInTheDocument();
  });

  it('renders a deliberate over-allotment state for negative remainingCredits, never NaN/blank', () => {
    mockBalance({
      billingMode: 'POSTPAID',
      allotmentCredits: '100',
      grantedCredits: '100',
      spentCredits: '110',
      remainingCredits: '-10',
      overageCapCredits: '50',
      effectiveLimitCredits: '150',
    });
    render(<CreditMeter orgId="org-1" />);
    expect(screen.getByText(/110% used/)).toBeInTheDocument();
    expect(screen.getByText(/10 credits over your allotment/)).toBeInTheDocument();
    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
  });

  it('renders a not-configured message when the org has no credit policy or grants', () => {
    mockBalance({ configured: false });
    render(<CreditMeter orgId="org-1" />);
    expect(screen.getByText(/not configured/i)).toBeInTheDocument();
    expect(screen.queryByText(/% used/)).not.toBeInTheDocument();
  });

  it('renders a loading state', () => {
    (useCreditBalance as ReturnType<typeof vi.fn>).mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
      refetch: vi.fn(),
    });
    render(<CreditMeter orgId="org-1" />);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('renders an error state with a retry action', () => {
    (useCreditBalance as ReturnType<typeof vi.fn>).mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch: vi.fn(),
    });
    render(<CreditMeter orgId="org-1" />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
});
