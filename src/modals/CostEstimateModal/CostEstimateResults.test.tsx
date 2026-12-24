import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CostEstimateResults } from './CostEstimateResults';
import type { CostEstimateResponseDTO } from '@kineticflux/shared-dto/cost/cost-estimate.dto';

vi.mock('@redbricksoftware/token-svc-ui', () => ({
  CostEstimator: () => null,
}));

function makeData(overrides: Partial<CostEstimateResponseDTO['total']> = {}): CostEstimateResponseDTO {
  return {
    perVertex: [],
    total: {
      lowUsd: '0.001',
      expectedUsd: '0.005',
      highUsd: '0.010',
      ...overrides,
    },
    warnings: [],
  };
}

describe('CostEstimateResults — safeCost guard', () => {
  it('renders normal cost values as formatted currency', () => {
    render(
      <CostEstimateResults
        orgId="org-1"
        data={makeData()}
        prefill={undefined}
        vertexLabelById={{}}
      />,
    );
    // $0.01 appears in high range and expected range
    const cells = screen.getAllByText(/\$0\.01/);
    expect(cells.length).toBeGreaterThan(0);
  });

  it('renders "—" fallback when highUsd is NaN (not a finite number)', () => {
    render(
      <CostEstimateResults
        orgId="org-1"
        data={makeData({ highUsd: 'abc' })}
        prefill={undefined}
        vertexLabelById={{}}
      />,
    );
    // The "—" unavailable fallback should appear in the range or expected
    // Use a function matcher because the dash may appear in compound text nodes
    const cells = screen.getAllByText((text) => text.includes('—'));
    expect(cells.length).toBeGreaterThan(0);
  });

  it('renders "—" fallback when a cost value is negative', () => {
    render(
      <CostEstimateResults
        orgId="org-1"
        data={makeData({ highUsd: '-0.5' })}
        prefill={undefined}
        vertexLabelById={{}}
      />,
    );
    const cells = screen.getAllByText((text) => text.includes('—'));
    expect(cells.length).toBeGreaterThan(0);
  });

  it('does not throw when all cost values are zero', () => {
    expect(() =>
      render(
        <CostEstimateResults
          orgId="org-1"
          data={makeData({ lowUsd: '0', expectedUsd: '0', highUsd: '0' })}
          prefill={undefined}
          vertexLabelById={{}}
        />,
      ),
    ).not.toThrow();
    const cells = screen.getAllByText((text) => text.includes('$0.00'));
    expect(cells.length).toBeGreaterThan(0);
  });
});
