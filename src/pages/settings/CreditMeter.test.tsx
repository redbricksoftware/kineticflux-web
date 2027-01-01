import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';

vi.mock('@/api/credits/useCreditBalance', () => ({ useCreditBalance: vi.fn() }));
vi.mock('@/api/credits/useCreditPolicy', () => ({ useCreditPolicy: vi.fn() }));

import { useCreditBalance } from '@/api/credits/useCreditBalance';
import { useCreditPolicy } from '@/api/credits/useCreditPolicy';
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

function mockPolicy(overrides: Record<string, unknown> = {}) {
  (useCreditPolicy as ReturnType<typeof vi.fn>).mockReturnValue({
    data: {
      orgId: 'org-1',
      billingMode: 'PREPAID',
      billingPeriod: 'MONTHLY',
      allotmentCredits: '100',
      overageCapCredits: null,
      rolloverPercent: 0,
      thresholdPercents: [],
      negotiatedOverageRateMicroCents: null,
      ...overrides,
    },
    isLoading: false,
    isError: false,
  });
}

describe('CreditMeter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPolicy();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['0', '5000', '4000', '1000', '80'],
    ['100', '5100', '150', '4950', '3'],
    ['0', '0', '0', '0', '0'],
    ['0', '0', '5', '-5', '100'],
  ])('measures use against all that was granted: allotment %s, granted %s, spent %s (web-058-01)', (allotmentCredits, grantedCredits, spentCredits, remainingCredits, pct) => {
    mockBalance({ allotmentCredits, grantedCredits, spentCredits, remainingCredits, effectiveLimitCredits: grantedCredits });
    render(<CreditMeter orgId="org-1" />);
    expect(screen.getByText(`${pct}% used`)).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', pct);
  });

  it('renders % used and credits left from a CreditVerdictDTO', () => {
    mockBalance({ allotmentCredits: '100', remainingCredits: '40', spentCredits: '60' });
    render(<CreditMeter orgId="org-1" />);
    expect(screen.getByText(/60% used/)).toBeInTheDocument();
    expect(screen.getByText(/40 credits left/)).toBeInTheDocument();
  });

  describe('postpaid without an overage cap (D30)', () => {
    const uncapped = { billingMode: 'POSTPAID', overageCapCredits: null, effectiveLimitCredits: '100' };

    it('says that runs go on and the overage is billed, not that the credits run out', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-05-15T12:00:00Z'));
      mockBalance({ ...uncapped, spentCredits: '60', remainingCredits: '40' });
      render(<CreditMeter orgId="org-1" />);
      expect(screen.getByText(/used up around.*runs then go on and the overage is billed/i)).toBeInTheDocument();
      expect(screen.queryByText(/runs out/)).not.toBeInTheDocument();
    });

    it('shows overage once the credits are used up', () => {
      mockBalance({ ...uncapped, spentCredits: '110', remainingCredits: '-10' });
      render(<CreditMeter orgId="org-1" />);
      expect(screen.getByText('10 credits of overage')).toBeInTheDocument();
      expect(screen.getByText(/runs go on, and the overage is billed/i)).toBeInTheDocument();
      expect(screen.queryByText(/runs out|over your allotment/)).not.toBeInTheDocument();
    });

    // `canProceed` stays true, so that only the terms can make the difference.
    it.each([
      ['prepaid', { ...uncapped, billingMode: 'PREPAID' }],
      ['capped postpaid', { ...uncapped, overageCapCredits: '50' }],
    ])('never tells a %s org that runs go on and are billed', (_name, terms) => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-05-15T12:00:00Z'));
      mockBalance({ ...terms, spentCredits: '60', remainingCredits: '40' });
      const { unmount } = render(<CreditMeter orgId="org-1" />);
      expect(screen.getByText(/runs out around/)).toBeInTheDocument();
      expect(screen.queryByText(/overage is billed/i)).not.toBeInTheDocument();
      unmount();

      mockBalance({ ...terms, spentCredits: '110', remainingCredits: '-10' });
      render(<CreditMeter orgId="org-1" />);
      expect(screen.getByText(/110% used/)).toBeInTheDocument();
      expect(screen.queryByText(/overage is billed/i)).not.toBeInTheDocument();
    });

    it('does not say so to an org that is stopped there (a trial)', () => {
      mockBalance({ ...uncapped, spentCredits: '110', remainingCredits: '-10', canProceed: false, blockedBy: 'CREDITS' });
      render(<CreditMeter orgId="org-1" />);
      expect(screen.getByText(/10 credits over your allotment/)).toBeInTheDocument();
      expect(screen.queryByText(/runs go on/i)).not.toBeInTheDocument();
    });
  });

  it('renders overage for negative remainingCredits while the org may proceed, never NaN/blank', () => {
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
    expect(screen.getByText('10 credits of overage')).toBeInTheDocument();
    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
  });

  it('renders remainingCredits and spentCredits above 2^53 exactly (no float round-trip through Number())', () => {
    // 9007199254740993 = 2^53 + 1 — the smallest integer JS's Number type
    // cannot represent exactly (it silently rounds to 9007199254740992, an
    // off-by-one). Routing this string through BigInt end-to-end must render
    // the exact digit string.
    //
    // The clock is pinned because the projection branch is date-derived: on
    // days 1-2 of a period computeSpendProjection returns `tooEarly`, whose
    // line echoes spentCredits back as an EXACT count. That branch used to
    // render it from the float, so this test passed for most of a month and
    // failed on the 1st and 2nd. Day 2 is pinned deliberately — it exercises
    // the branch that was wrong rather than avoiding it.
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-02T12:00:00Z'));
    mockBalance({
      allotmentCredits: '18014398509481986',
      spentCredits: '9007199254740993',
      remainingCredits: '9007199254740993',
      effectiveLimitCredits: '18014398509481986',
    });
    render(<CreditMeter orgId="org-1" />);
    expect(screen.getByText(/9,007,199,254,740,993 credits left/)).toBeInTheDocument();
    expect(screen.getByText(/9,007,199,254,740,993 credits spent so far this period/)).toBeInTheDocument();
    expect(screen.queryByText(/9,007,199,254,740,992/)).not.toBeInTheDocument();
  });

  it('renders the projection cap above 2^53 exactly while the projected estimate stays a float', () => {
    // 18014398509481985 = 2^54 + 1, likewise unrepresentable (rounds to
    // ...984). The cap is a configured limit the user reads as exact, so it
    // comes from the bigint string; `projected` is an inherently approximate
    // linear extrapolation and is allowed to be float-derived.
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-15T12:00:00Z'));
    mockBalance({
      allotmentCredits: '18014398509481985',
      spentCredits: '9007199254740993',
      remainingCredits: '9007199254740992',
      effectiveLimitCredits: '18014398509481985',
    });
    render(<CreditMeter orgId="org-1" />);
    expect(screen.getByText(/of 18,014,398,509,481,985 credits/)).toBeInTheDocument();
    expect(screen.queryByText(/18,014,398,509,481,984/)).not.toBeInTheDocument();
  });

  it('renders a not-configured message when the org has no credit policy or grants', () => {
    mockBalance({ configured: false });
    render(<CreditMeter orgId="org-1" />);
    expect(screen.getByText(/not configured/i)).toBeInTheDocument();
    expect(screen.queryByText(/% used/)).not.toBeInTheDocument();
  });

  it('shows used credits and no limit set without a negative balance when unconfigured', () => {
    mockBalance({
      configured: false,
      allotmentCredits: '0',
      grantedCredits: '0',
      spentCredits: '23',
      remainingCredits: '-23',
      effectiveLimitCredits: '0',
    });
    render(<CreditMeter orgId="org-1" />);
    expect(screen.getByText(/23 credits used/i)).toBeInTheDocument();
    expect(screen.getByText(/no limit set/i)).toBeInTheDocument();
    expect(screen.queryByText(/-23/)).not.toBeInTheDocument();
  });

  it('says that the reload failed when credit tracking is not configured (web-923-05)', () => {
    (useCreditBalance as ReturnType<typeof vi.fn>).mockReturnValue({ data: { configured: false }, isLoading: false, isError: true, refetch: vi.fn() });
    render(<CreditMeter orgId="org-1" />);
    expect(screen.getByText(/not configured/i)).toBeInTheDocument();
    expect(within(screen.getByRole('alert')).getByRole('button')).toBeInTheDocument();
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

  describe('billing-period-aware projection', () => {
    it('projects against quarter bounds for a QUARTERLY org, not a hardcoded calendar month', () => {
      // 2026-05-15T12:00Z falls in the Apr1-Jul1 quarter: 45 days elapsed
      // (Math.ceil) of a 91-day quarter. spentCredits=440 against a 1000 cap
      // projects to 89%. A (wrong) calendar-month assumption would instead
      // see 15 days elapsed of 31 -> projects to 91%. The two are
      // distinguishable, so asserting 89% proves the quarter bounds were
      // actually used, not a hardcoded current-month range.
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-05-15T12:00:00Z'));
      mockPolicy({ billingPeriod: 'QUARTERLY' });
      mockBalance({
        allotmentCredits: '1000',
        spentCredits: '440',
        remainingCredits: '560',
        effectiveLimitCredits: '1000',
      });
      render(<CreditMeter orgId="org-1" />);
      expect(screen.getByText(/89%\)/)).toBeInTheDocument();
      expect(screen.queryByText(/91%\)/)).not.toBeInTheDocument();
    });

    it('suppresses the specific run-out date while the policy is still loading', () => {
      (useCreditPolicy as ReturnType<typeof vi.fn>).mockReturnValue({
        data: undefined,
        isLoading: true,
        isError: false,
      });
      mockBalance({
        allotmentCredits: '100',
        spentCredits: '60',
        remainingCredits: '40',
        effectiveLimitCredits: '100',
      });
      render(<CreditMeter orgId="org-1" />);
      // Falls back to the date-free "spent so far" line instead of asserting
      // a month-derived (possibly wrong) run-out date.
      expect(screen.getByText(/60 credits spent so far this period/)).toBeInTheDocument();
      expect(screen.queryByText(/runs out around/)).not.toBeInTheDocument();
    });

    it('suppresses it while a switch of the billing period waits: the policy then holds the next period', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-05-15T12:00:00Z'));
      mockPolicy({ billingPeriod: 'QUARTERLY', termsEffectiveAt: '2026-07-01T00:00:00.000Z' });
      mockBalance();
      render(<CreditMeter orgId="org-1" />);
      expect(screen.getByText(/60 credits spent so far this period/)).toBeInTheDocument();
      expect(screen.queryByText(/runs out around/)).not.toBeInTheDocument();
    });

    it('suppresses the specific run-out date when the policy fetch errors', () => {
      (useCreditPolicy as ReturnType<typeof vi.fn>).mockReturnValue({
        data: undefined,
        isLoading: false,
        isError: true,
      });
      mockBalance({
        allotmentCredits: '100',
        spentCredits: '60',
        remainingCredits: '40',
        effectiveLimitCredits: '100',
      });
      render(<CreditMeter orgId="org-1" />);
      expect(screen.getByText(/60 credits spent so far this period/)).toBeInTheDocument();
      expect(screen.queryByText(/runs out around/)).not.toBeInTheDocument();
    });
  });
});
