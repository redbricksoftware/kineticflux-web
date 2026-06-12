import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@/api/cost/useDailyUsageRollups', () => ({ useDailyUsageRollups: vi.fn() }));
vi.mock('@/api/budget', () => ({ useOrgBudgetConfigForOrg: vi.fn() }));

// web-34-F5: Recharts renders nothing meaningful in jsdom (zero-size SVG, no paths).
// Mock the entire chart layer to render predictable, queryable output that reflects
// WHAT the chart would render (historical/projected areas, cap line) without
// depending on internal SVG rendering that jsdom cannot exercise.
vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="recharts-container">{children}</div>
  ),
  AreaChart: ({ children, data }: { children: React.ReactNode; data: unknown[] }) => (
    <div data-testid="area-chart" data-point-count={data?.length ?? 0}>{children}</div>
  ),
  Area: ({ dataKey, strokeDasharray }: { dataKey: string; strokeDasharray?: string }) => (
    <div
      data-testid={`area-${dataKey}`}
      data-projected={strokeDasharray ? 'true' : undefined}
    />
  ),
  CartesianGrid: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
  ReferenceLine: ({ y }: { y: number }) => (
    <div data-testid="cap-reference-line" data-y={y} />
  ),
  ReferenceDot: () => null,
}));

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

  it('renders a chart (not empty state) with both historical and projected Area series when data is present', () => {
    // web-34-F5: assert that the chart renders historical and projected data
    // series (not just the container shell) when rollup data is provided.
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
    render(<CostTrendChart orgId="orgA" from="2026-05-01" to="2026-06-01" />);
    // Should NOT show the empty state
    expect(screen.queryByText(/no usage data/i)).not.toBeInTheDocument();
    // Both Area series must be rendered
    expect(screen.getByTestId('area-historicalTotal')).toBeInTheDocument();
    expect(screen.getByTestId('area-projectedTotal')).toBeInTheDocument();
    // Projected area uses a strokeDasharray (dashed)
    expect(screen.getByTestId('area-projectedTotal')).toHaveAttribute('data-projected', 'true');
    // The AreaChart receives the computed data points
    const chart = screen.getByTestId('area-chart');
    expect(Number(chart.getAttribute('data-point-count'))).toBeGreaterThan(0);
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
    render(<CostTrendChart orgId="orgA" from="2026-05-01" to="2026-06-01" />);
    // When a cap is set, a ReferenceLine should render with the cap value ($50)
    const refLine = screen.getByTestId('cap-reference-line');
    expect(refLine).toBeInTheDocument();
    // 5000 cents = $50.00; the chart converts cents to dollars for display
    expect(Number(refLine.getAttribute('data-y'))).toBeCloseTo(50, 1);
  });
});
