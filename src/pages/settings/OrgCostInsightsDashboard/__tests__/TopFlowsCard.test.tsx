import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@/api/cost/useTopFlowsByCost', () => ({ useTopFlowsByCost: vi.fn() }));

import { useTopFlowsByCost } from '@/api/cost/useTopFlowsByCost';
import { TopFlowsCard } from '../TopFlowsCard';

describe('TopFlowsCard', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders ranked items with cost', () => {
    (useTopFlowsByCost as ReturnType<typeof vi.fn>).mockReturnValue({
      data: {
        items: [
          { flowId: 'a', flowName: 'Lead enrichment', totalCostCents: '4000', runCount: '10' },
          { flowId: 'b', flowName: 'Slack digest', totalCostCents: '1000', runCount: '5' },
        ],
        from: 'F', to: 'T', limit: 5,
      },
      isLoading: false,
    });
    render(<TopFlowsCard orgId="orgA" from="F" to="T" />);
    expect(screen.getByText('Lead enrichment')).toBeInTheDocument();
    expect(screen.getByText('Slack digest')).toBeInTheDocument();
    expect(screen.getByText(/\$40\.00/)).toBeInTheDocument();
    expect(screen.getByText(/10 runs/i)).toBeInTheDocument();
  });

  it('renders empty state when no items', () => {
    (useTopFlowsByCost as ReturnType<typeof vi.fn>).mockReturnValue({
      data: { items: [], from: 'F', to: 'T', limit: 5 },
      isLoading: false,
    });
    render(<TopFlowsCard orgId="orgA" from="F" to="T" />);
    expect(screen.getByText(/no flows have used LLM credits/i)).toBeInTheDocument();
  });

  it('renders deleted-flow fallback label when flowName is null', () => {
    (useTopFlowsByCost as ReturnType<typeof vi.fn>).mockReturnValue({
      data: {
        items: [{ flowId: 'a', flowName: null, totalCostCents: '500', runCount: '1' }],
        from: 'F', to: 'T', limit: 5,
      },
      isLoading: false,
    });
    render(<TopFlowsCard orgId="orgA" from="F" to="T" />);
    expect(screen.getByText(/\(deleted flow\)/i)).toBeInTheDocument();
  });
});
