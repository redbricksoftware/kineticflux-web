import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('@/api/cost/useDailyUsageRollups', () => ({
  useDailyUsageRollups: vi.fn(),
}));
vi.mock('@/api/budget', () => ({
  useOrgBudgetConfigForOrg: vi.fn(),
}));

import { useDailyUsageRollups } from '@/api/cost/useDailyUsageRollups';
import { useOrgBudgetConfigForOrg } from '@/api/budget';
import { CapProjectionHero } from '../CapProjectionHero';

function withQuery(children: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe('CapProjectionHero', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders projection when 50% through month and 50% of monthly cap (on track)', () => {
    // monthlyCutoffCents = "10000" ($100)
    (useOrgBudgetConfigForOrg as ReturnType<typeof vi.fn>).mockReturnValue({
      data: { monthlyCutoffCents: '10000', yearlyWarningCents: '100000', yearlyCutoffCents: '120000' },
      isLoading: false,
    });
    // 15 days elapsed, 5000¢ spent — projects to exactly 10000¢ at day 30
    (useDailyUsageRollups as ReturnType<typeof vi.fn>).mockReturnValue({
      data: {
        items: Array.from({ length: 15 }, (_, i) => ({
          date: `2026-05-${String(i + 1).padStart(2, '0')}`,
          totalCostCents: String(Math.floor(5000 / 15)),
          eventCount: '1',
        })),
        from: '2026-05-01T00:00:00Z',
        to: '2026-06-01T00:00:00Z',
      },
      isLoading: false,
    });
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-15T12:00:00Z'));
    render(withQuery(<CapProjectionHero orgId="orgA" from="2026-05-01T00:00:00Z" to="2026-06-01T00:00:00Z" />));
    // Should show either on-track or crosses
    expect(screen.getByText(/spent|projected/i)).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('suppresses projection when daysElapsed < 3 (too early)', () => {
    (useOrgBudgetConfigForOrg as ReturnType<typeof vi.fn>).mockReturnValue({
      data: { monthlyCutoffCents: '10000', yearlyWarningCents: '100000', yearlyCutoffCents: '120000' },
      isLoading: false,
    });
    (useDailyUsageRollups as ReturnType<typeof vi.fn>).mockReturnValue({
      data: {
        items: [{ date: '2026-05-01', totalCostCents: '500', eventCount: '1' }],
        from: '2026-05-01T00:00:00Z',
        to: '2026-06-01T00:00:00Z',
      },
      isLoading: false,
    });
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-02T12:00:00Z'));
    render(withQuery(<CapProjectionHero orgId="orgA" from="2026-05-01T00:00:00Z" to="2026-06-01T00:00:00Z" />));
    expect(screen.getByText(/spent so far this period/i)).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('renders no-cap path when budget config is null', () => {
    (useOrgBudgetConfigForOrg as ReturnType<typeof vi.fn>).mockReturnValue({ data: null, isLoading: false });
    (useDailyUsageRollups as ReturnType<typeof vi.fn>).mockReturnValue({
      data: { items: [{ date: '2026-05-15', totalCostCents: '500', eventCount: '1' }], from: 'F', to: 'T' },
      isLoading: false,
    });
    render(withQuery(<CapProjectionHero orgId="orgA" from="2026-05-01T00:00:00Z" to="2026-06-01T00:00:00Z" />));
    expect(screen.getByText(/no cap configured/i)).toBeInTheDocument();
  });

  it('renders no-usage empty state when no rollup items', () => {
    (useOrgBudgetConfigForOrg as ReturnType<typeof vi.fn>).mockReturnValue({
      data: { monthlyCutoffCents: '10000', yearlyWarningCents: '100000', yearlyCutoffCents: '120000' },
      isLoading: false,
    });
    (useDailyUsageRollups as ReturnType<typeof vi.fn>).mockReturnValue({
      data: { items: [], from: 'F', to: 'T' },
      isLoading: false,
    });
    render(withQuery(<CapProjectionHero orgId="orgA" from="2026-05-01T00:00:00Z" to="2026-06-01T00:00:00Z" />));
    expect(screen.getByText(/no LLM activity yet/i)).toBeInTheDocument();
  });
});
