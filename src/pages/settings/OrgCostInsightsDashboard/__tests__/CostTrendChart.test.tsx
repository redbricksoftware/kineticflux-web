import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import type * as Recharts from 'recharts';

vi.mock('@/api/cost/useDailyUsageRollups', () => ({ useDailyUsageRollups: vi.fn() }));
vi.mock('@/api/budget', () => ({ useOrgBudgetConfigForOrg: vi.fn() }));

// Recharts ResponsiveContainer needs a real DOMRect; jsdom returns 0×0.
// Override with a fixed-size div so the chart renders.
vi.mock('recharts', async () => {
  const actual = await vi.importActual<typeof Recharts>('recharts');
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div className="recharts-responsive-container" style={{ width: 600, height: 300 }}>{children}</div>
    ),
  };
});

import { useDailyUsageRollups } from '@/api/cost/useDailyUsageRollups';
import { useOrgBudgetConfigForOrg } from '@/api/budget';
import { CostTrendChart } from '../CostTrendChart';

describe('CostTrendChart', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders empty state when no rollups', () => {
    (useDailyUsageRollups as ReturnType<typeof vi.fn>).mockReturnValue({
      data: { items: [], from: 'F', to: 'T' },
      isLoading: false,
    });
    (useOrgBudgetConfigForOrg as ReturnType<typeof vi.fn>).mockReturnValue({ data: undefined });
    render(<CostTrendChart orgId="orgA" from="F" to="T" />);
    expect(screen.getByText(/no usage data/i)).toBeInTheDocument();
  });

  it('renders a chart (not empty state) with both historical and projection areas when data is present', () => {
    // web-34-F5: the previous assertion only checked the mock container div exists,
    // which renders unconditionally regardless of chartData content. Assert on
    // behavioral artifacts: no empty-state text, and the recharts AreaChart is
    // present within the chart container.
    (useDailyUsageRollups as ReturnType<typeof vi.fn>).mockReturnValue({
      data: {
        items: [
          { date: '2026-05-01', totalCostCents: '100', eventCount: '1' },
          { date: '2026-05-02', totalCostCents: '200', eventCount: '2' },
        ],
        from: '2026-05-01', to: '2026-06-01',
      },
      isLoading: false,
    });
    (useOrgBudgetConfigForOrg as ReturnType<typeof vi.fn>).mockReturnValue({
      data: { monthlyCutoffCents: '5000', yearlyWarningCents: '50000', yearlyCutoffCents: '60000' },
    });
    const { container } = render(<CostTrendChart orgId="orgA" from="2026-05-01" to="2026-06-01" />);
    // Should NOT show the empty state
    expect(screen.queryByText(/no usage data/i)).not.toBeInTheDocument();
    // recharts renders an <svg> inside the mocked container when data is present
    expect(container.querySelector('svg')).toBeInTheDocument();
    // The Recharts AreaChart injects .recharts-area-area elements for each Area series
    // (historicalTotal + projectedTotal). Assert at least one path was rendered.
    expect(container.querySelector('.recharts-area')).toBeInTheDocument();
  });

  it('renders the cap reference line when budget monthlyCutoffCents is set', () => {
    (useDailyUsageRollups as ReturnType<typeof vi.fn>).mockReturnValue({
      data: {
        items: [{ date: '2026-05-01', totalCostCents: '100', eventCount: '1' }],
        from: '2026-05-01', to: '2026-06-01',
      },
      isLoading: false,
    });
    (useOrgBudgetConfigForOrg as ReturnType<typeof vi.fn>).mockReturnValue({
      data: { monthlyCutoffCents: '5000' },
    });
    const { container } = render(<CostTrendChart orgId="orgA" from="2026-05-01" to="2026-06-01" />);
    // When a cap is set, recharts renders a ReferenceLine which adds a line element.
    expect(container.querySelector('.recharts-reference-line')).toBeInTheDocument();
  });
});
