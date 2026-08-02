import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@/api/cost/useDailyUsageRollups', () => ({ useDailyUsageRollups: vi.fn() }));
vi.mock('@/api/credits/useCreditPolicy', () => ({ useCreditPolicy: vi.fn() }));

// web-34-F5: Recharts renders nothing meaningful in jsdom (zero-size SVG, no paths).
// Mock the entire chart layer to render predictable, queryable output that reflects
// WHAT the chart would render (the stacked source series, the projection, the cap
// line) without depending on internal SVG rendering that jsdom cannot exercise.
vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="recharts-container">{children}</div>
  ),
  AreaChart: ({ children, data }: { children: React.ReactNode; data: unknown[] }) => (
    <div data-testid="area-chart" data-point-count={data?.length ?? 0}>{children}</div>
  ),
  Area: ({ dataKey, strokeDasharray, stackId, name }: { dataKey: string; strokeDasharray?: string; stackId?: string; name?: string }) => (
    <div
      data-testid={`area-${dataKey}`}
      data-projected={strokeDasharray ? 'true' : undefined}
      data-stack-id={stackId}
      data-name={name}
    />
  ),
  CartesianGrid: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
  Legend: () => <div data-testid="legend" />,
  ReferenceLine: ({ y }: { y: number }) => (
    <div data-testid="cap-reference-line" data-y={y} />
  ),
  ReferenceDot: ({ x, y }: { x: string; y: number }) => (
    <div data-testid="anomaly-dot" data-x={x} data-y={y} />
  ),
}));

import { useDailyUsageRollups } from '@/api/cost/useDailyUsageRollups';
import { useCreditPolicy } from '@/api/credits/useCreditPolicy';
import { CostTrendChart } from '../CostTrendChart';

const rollupsMock = () => useDailyUsageRollups as unknown as ReturnType<typeof vi.fn>;
const policyMock = () => useCreditPolicy as unknown as ReturnType<typeof vi.fn>;

/** One day of the credit-denominated series. `micro` values are micro-credits. */
function day(date: string, llmMicro: string, flowComputeMicro: string) {
  return {
    date,
    totalCostCents: '0',
    eventCount: '0',
    llmCreditsMicro: llmMicro,
    flowComputeCreditsMicro: flowComputeMicro,
    totalCreditsMicro: String(BigInt(llmMicro) + BigInt(flowComputeMicro)),
  };
}

describe('CostTrendChart', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    policyMock().mockReturnValue({ data: undefined });
  });

  it('renders empty state when no rollups', () => {
    rollupsMock().mockReturnValue({ data: { items: [], from: 'F', to: 'T' }, isLoading: false });
    render(<CostTrendChart orgId="orgA" from="F" to="T" />);
    expect(screen.getByText(/no usage data/i)).toBeInTheDocument();
  });

  it('stacks the two credit sources and renders the projection series', () => {
    rollupsMock().mockReturnValue({
      data: {
        items: [day('2026-05-01', '1000000', '500000'), day('2026-05-02', '2000000', '250000')],
        from: '2026-05-01',
        to: '2026-06-01',
      },
      isLoading: false,
    });
    render(<CostTrendChart orgId="orgA" from="2026-05-01" to="2026-06-01" />);

    expect(screen.queryByText(/no usage data/i)).not.toBeInTheDocument();
    const llm = screen.getByTestId('area-llmCredits');
    const compute = screen.getByTestId('area-flowComputeCredits');
    // Same stackId — the two segments sum to the day's total rather than
    // overplotting each other.
    expect(llm).toHaveAttribute('data-stack-id', 'spend');
    expect(compute).toHaveAttribute('data-stack-id', 'spend');
    // The projection is deliberately OUTSIDE the stack (no stackId).
    const projected = screen.getByTestId('area-projectedTotal');
    expect(projected).toHaveAttribute('data-projected', 'true');
    expect(projected).not.toHaveAttribute('data-stack-id');
    expect(Number(screen.getByTestId('area-chart').getAttribute('data-point-count'))).toBeGreaterThan(0);
  });

  it('renders a legend so the two sources are not distinguished by colour alone', () => {
    rollupsMock().mockReturnValue({
      data: { items: [day('2026-05-01', '1000000', '500000')], from: '2026-05-01', to: '2026-06-01' },
      isLoading: false,
    });
    render(<CostTrendChart orgId="orgA" from="2026-05-01" to="2026-06-01" />);
    expect(screen.getByTestId('legend')).toBeInTheDocument();
    expect(screen.getByTestId('area-llmCredits')).toHaveAttribute('data-name', 'LLM');
    expect(screen.getByTestId('area-flowComputeCredits')).toHaveAttribute('data-name', 'Flow compute');
  });

  // The ruling's headline case: an org running pure-integration flows charges
  // credits every day and zero cents. It used to render a flat "$0.00" series.
  it('plots a flow-compute-only org instead of a flat zero series', () => {
    rollupsMock().mockReturnValue({
      data: {
        items: [day('2026-05-01', '0', '3000000'), day('2026-05-02', '0', '4000000')],
        from: '2026-05-01',
        to: '2026-06-01',
      },
      isLoading: false,
    });
    render(<CostTrendChart orgId="orgA" from="2026-05-01" to="2026-06-01" />);
    expect(screen.queryByText(/no usage data/i)).not.toBeInTheDocument();
    expect(screen.getByTestId('area-flowComputeCredits')).toBeInTheDocument();
    // The projection is driven by TOTAL credits, so it is non-zero here — under
    // the old cents-derived rate it would have been 0 for this org.
    expect(screen.getByTestId('area-projectedTotal')).toBeInTheDocument();
  });

  it('draws the cap reference line from the daily velocity cap, in credits', () => {
    rollupsMock().mockReturnValue({
      data: { items: [day('2026-05-01', '1000000', '0')], from: '2026-05-01', to: '2026-06-01' },
      isLoading: false,
    });
    policyMock().mockReturnValue({ data: { dailyCutoffCredits: '250' } });
    render(<CostTrendChart orgId="orgA" from="2026-05-01" to="2026-06-01" />);
    expect(Number(screen.getByTestId('cap-reference-line').getAttribute('data-y'))).toBe(250);
  });

  it('omits the cap line when no daily velocity cap is set', () => {
    rollupsMock().mockReturnValue({
      data: { items: [day('2026-05-01', '1000000', '0')], from: '2026-05-01', to: '2026-06-01' },
      isLoading: false,
    });
    policyMock().mockReturnValue({ data: { dailyCutoffCredits: null } });
    render(<CostTrendChart orgId="orgA" from="2026-05-01" to="2026-06-01" />);
    expect(screen.queryByTestId('cap-reference-line')).not.toBeInTheDocument();
  });
});
