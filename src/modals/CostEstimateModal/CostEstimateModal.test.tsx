import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CostEstimateModal } from './CostEstimateModal';

vi.mock('@/api/cost/useEstimateFlowCost', () => ({
  useEstimateFlowCost: () => ({
    mutate: vi.fn(),
    data: {
      perVertex: [
        { vertexId: 'agent', componentName: 'agent', lowUsd: '0.001000', expectedUsd: '0.005000', highUsd: '2.300000', resolvedModelId: 'claude-opus-4-7' },
        { vertexId: 'llm', componentName: 'llm', lowUsd: '0.000000', expectedUsd: '0.000000', highUsd: '0.000000', resolvedModelId: null },
      ],
      total: { lowUsd: '0.001000', expectedUsd: '0.005000', highUsd: '2.300000' },
      warnings: [],
    },
    missingSampleVertexIds: [],
    isPending: false,
    error: undefined,
  }),
}));

vi.mock('@/api/cost/useFlowSampleSizes', () => ({
  useFlowSampleSizes: () => ({
    data: { sampleSizesByVertexId: { trigger: 100 }, sourcedFromRunId: 'run-id-12345678' },
    isLoading: false,
  }),
}));

const noopFlow = {
  nodes: [
    { id: 'agent', position: { x: 0, y: 0 }, data: { componentId: 'kineticflux.agent', label: 'Agent #1' } },
    { id: 'llm', position: { x: 0, y: 0 }, data: { componentId: 'kineticflux.llm' } },
  ],
  edges: [],
  viewport: { x: 0, y: 0, zoom: 1 },
} as any;

function wrapper({ children }: { children: React.ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return QueryClientProvider({ client: qc, children });
}

describe('CostEstimateModal', () => {
  it('renders total range', () => {
    render(<CostEstimateModal orgId="o1" flowId="f1" flowData={noopFlow} onClose={() => {}} />, { wrapper });
    expect(screen.getByRole('dialog')).toBeDefined();
    // total.highUsd '2.300000' → formatCostCeil2 → '$2.30'
    // appears in both the total range and the per-vertex row
    expect(screen.getAllByText(/\$2\.30/).length).toBeGreaterThan(0);
  });

  it('renders per-vertex rows in descending highUsd order', () => {
    render(<CostEstimateModal orgId="o1" flowId="f1" flowData={noopFlow} onClose={() => {}} />, { wrapper });
    const list = screen.getByLabelText(/per vertex/i);
    const items = list.querySelectorAll('li');
    expect(items.length).toBe(2);
    // First item should be the agent (high $2.30); second the llm ($0)
    expect(items[0]!.textContent).toContain('Agent #1');
  });
});
