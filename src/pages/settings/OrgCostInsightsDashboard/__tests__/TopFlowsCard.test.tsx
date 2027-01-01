import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@/api/cost/useTopFlowsByCost', () => ({ useTopFlowsByCost: vi.fn() }));

import userEvent from '@testing-library/user-event';
import { makeAxiosError } from '@/test/makeAxiosError';
import { useTopFlowsByCost } from '@/api/cost/useTopFlowsByCost';
import { TopFlowsCard } from '../TopFlowsCard';

const topFlowsMock = () => useTopFlowsByCost as unknown as ReturnType<typeof vi.fn>;

describe('TopFlowsCard', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders ranked items in credits, not dollars', () => {
    topFlowsMock().mockReturnValue({
      data: {
        items: [
          { flowId: 'a', flowName: 'Lead enrichment', totalCostCents: '4000', totalCreditsMicro: '40000000', runCount: '10' },
          { flowId: 'b', flowName: 'Slack digest', totalCostCents: '1000', totalCreditsMicro: '10000000', runCount: '5' },
        ],
        from: 'F', to: 'T', limit: 5,
      },
      isLoading: false,
    });
    render(<TopFlowsCard orgId="orgA" from="F" to="T" />);
    expect(screen.getByText('Lead enrichment')).toBeInTheDocument();
    expect(screen.getByText(/40 credits/)).toBeInTheDocument();
    expect(screen.getByText(/10 credits/)).toBeInTheDocument();
    // Negative control for the re-denomination: no USD anywhere on the card.
    expect(screen.queryByText(/\$/)).not.toBeInTheDocument();
    expect(screen.getByText(/10 runs/i)).toBeInTheDocument();
  });

  it('computes the share percentage from credits', () => {
    topFlowsMock().mockReturnValue({
      data: {
        items: [
          { flowId: 'a', flowName: 'A', totalCostCents: '0', totalCreditsMicro: '75000000', runCount: '1' },
          { flowId: 'b', flowName: 'B', totalCostCents: '0', totalCreditsMicro: '25000000', runCount: '1' },
        ],
        from: 'F', to: 'T', limit: 5,
      },
      isLoading: false,
    });
    render(<TopFlowsCard orgId="orgA" from="F" to="T" />);
    expect(screen.getByText(/75%/)).toBeInTheDocument();
    expect(screen.getByText(/25%/)).toBeInTheDocument();
  });

  // A flow-compute-only flow charges credits and zero cents. Under the old
  // cents reducer it rendered "$0.00 · 0%" beside a real run count.
  it('renders a flow-compute-only flow with its real credit figure', () => {
    topFlowsMock().mockReturnValue({
      data: {
        items: [
          {
            flowId: 'a',
            flowName: 'Nightly sync',
            totalCostCents: '0',
            totalCreditsMicro: '12500000',
            flowComputeCreditsMicro: '12500000',
            llmCreditsMicro: '0',
            runCount: '30',
          },
        ],
        from: 'F', to: 'T', limit: 5,
      },
      isLoading: false,
    });
    render(<TopFlowsCard orgId="orgA" from="F" to="T" />);
    expect(screen.getByText(/12\.5 credits/)).toBeInTheDocument();
    expect(screen.getByText(/100%/)).toBeInTheDocument();
    expect(screen.queryByText(/\$0\.00/)).not.toBeInTheDocument();
  });

  // Micro-credits cross 2^53 at ~9e9 credits. The old reducer's Number() sum
  // drifted there; the exact bigint path must not.
  it('sums totals exactly beyond Number.MAX_SAFE_INTEGER micro-credits', () => {
    topFlowsMock().mockReturnValue({
      data: {
        items: [
          { flowId: 'a', flowName: 'Huge', totalCostCents: '0', totalCreditsMicro: '9007199254740993', runCount: '1' },
        ],
        from: 'F', to: 'T', limit: 5,
      },
      isLoading: false,
    });
    render(<TopFlowsCard orgId="orgA" from="F" to="T" />);
    expect(screen.getByText(/9,007,199,254\.74 credits/)).toBeInTheDocument();
  });

  it('renders empty state when no items', () => {
    topFlowsMock().mockReturnValue({
      data: { items: [], from: 'F', to: 'T', limit: 5 },
      isLoading: false,
    });
    render(<TopFlowsCard orgId="orgA" from="F" to="T" />);
    expect(screen.getByText(/no flows have used credits/i)).toBeInTheDocument();
  });

  it('renders deleted-flow fallback label when flowName is null', () => {
    topFlowsMock().mockReturnValue({
      data: {
        items: [{ flowId: 'a', flowName: null, totalCostCents: '500', totalCreditsMicro: '5000000', runCount: '1' }],
        from: 'F', to: 'T', limit: 5,
      },
      isLoading: false,
    });
    render(<TopFlowsCard orgId="orgA" from="F" to="T" />);
    expect(screen.getByText(/\(deleted flow\)/i)).toBeInTheDocument();
  });

  it('renders a calm unavailable message without Retry when the billing route is not configured', () => {
    topFlowsMock().mockReturnValue({
      isPending: false,
      isError: true,
      error: makeAxiosError(404, { code: 'BILLING_NOT_CONFIGURED', message: 'Billing service route is not configured' }),
      data: undefined,
      refetch: vi.fn(),
    });
    render(<TopFlowsCard orgId="orgA" from="F" to="T" />);
    expect(screen.getByText(/not available in this deployment/i)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument();
  });

  it('renders an ErrorState with Retry on generic errors', async () => {
    const refetch = vi.fn();
    topFlowsMock().mockReturnValue({
      isPending: false,
      isError: true,
      error: makeAxiosError(500, { message: 'boom' }),
      data: undefined,
      refetch,
    });
    render(<TopFlowsCard orgId="orgA" from="F" to="T" />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: /retry/i }));
    expect(refetch).toHaveBeenCalled();
  });
});
