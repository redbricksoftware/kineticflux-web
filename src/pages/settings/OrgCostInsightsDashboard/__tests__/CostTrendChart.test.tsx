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

  it('renders a chart shell when data is present', () => {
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
    expect(container.querySelector('.recharts-responsive-container')).toBeInTheDocument();
  });
});
