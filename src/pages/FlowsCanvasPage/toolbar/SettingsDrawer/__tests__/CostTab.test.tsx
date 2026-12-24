import { screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { renderWithProviders } from '@/test/renderWithProviders';
import { CostTab } from '../tabs/CostTab';

vi.mock('@/api/cost/useFlowSampleSizes', () => ({
  useFlowSampleSizes: () => ({ data: { sampleSizesByVertexId: {} }, isLoading: false }),
}));
vi.mock('@/api/cost/useEstimateFlowCost', () => ({
  useEstimateFlowCost: () => ({
    mutate: vi.fn(),
    data: undefined,
    missingSampleVertexIds: [],
    isPending: false,
    error: null,
  }),
}));
vi.mock('@redbricksoftware/token-svc-ui', () => ({
  CostEstimator: () => <div>cost-estimator</div>,
}));

describe('CostTab', () => {
  it('renders the cost view without modal chrome (no close button, no fixed overlay)', () => {
    renderWithProviders(
      <CostTab
        orgId="org-1"
        flowId="flow-1"
        flowData={{ nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } }}
      />,
    );
    expect(screen.queryByLabelText(/^close$/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /cost estimate/i })).not.toBeInTheDocument();
  });
});
