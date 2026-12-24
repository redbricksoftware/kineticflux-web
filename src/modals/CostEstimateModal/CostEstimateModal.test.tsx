import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { CostEstimateView } from './CostEstimateModal';
import * as useEstimateFlowCostModule from '@/api/cost/useEstimateFlowCost';
import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';
import type * as TokenSvcUi from '@redbricksoftware/token-svc-ui';

type EstimateHookResult = ReturnType<typeof useEstimateFlowCostModule.useEstimateFlowCost>;

vi.mock('@/api/cost/useEstimateFlowCost', () => {
  // One object, as from the real hook.
  const data = {
      perVertex: [
        {
          vertexId: 'agent',
          componentName: 'agent',
          lowUsd: '0.001000',
          expectedUsd: '0.005000',
          highUsd: '2.300000',
          resolvedModelId: 'claude-opus-4-7',
          llmVendor: 'anthropic',
          inputTokens: '1000',
          outputTokens: '4096',
        },
        { vertexId: 'llm', componentName: 'llm', lowUsd: '0.000000', expectedUsd: '0.000000', highUsd: '0.000000', resolvedModelId: null },
      ],
      total: { lowUsd: '0.001000', expectedUsd: '0.005000', highUsd: '2.300000' },
      warnings: [],
    };
  return {
  useEstimateFlowCost: vi.fn(() => ({
    mutate: vi.fn(),
    data,
    missingSampleVertexIds: [],
    isPending: false,
    error: undefined,
  })),
  };
});

vi.mock('@redbricksoftware/token-svc-ui', async (importOriginal) => {
  const actual = await importOriginal<typeof TokenSvcUi>();
  return {
    ...actual,
    CostEstimator: ({ orgId, llm, model }: { orgId?: string; llm: string; model: string }) => (
      <div data-testid="cost-estimator-stub">orgId={orgId}|llm={llm}|model={model}</div>
    ),
  };
});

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
} as FlowGraph;

function wrapper({ children }: { children: React.ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <MemoryRouter>
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    </MemoryRouter>
  );
}

describe('CostEstimateView', () => {
  it('renders total range and form disclosure (collapsed)', () => {
    render(<CostEstimateView orgId="o1" flowId="f1" flowData={noopFlow} />, { wrapper });
    // total.highUsd '2.300000' → formatCostCeil2 → '$2.30'
    // appears in both the total range and the per-vertex row
    expect(screen.getAllByText(/\$2\.30/).length).toBeGreaterThan(0);

    // The "Adjust inputs" form disclosure should be present and collapsed
    const details = document.querySelector('details');
    expect(details).not.toBeNull();
    expect(details!.open).toBe(false);
  });

  it('renders per-vertex rows in descending highUsd order', () => {
    render(<CostEstimateView orgId="o1" flowId="f1" flowData={noopFlow} />, { wrapper });
    const list = screen.getByLabelText(/per vertex/i);
    const items = list.querySelectorAll('li');
    expect(items.length).toBe(2);
    // First item should be the agent (high $2.30); second the llm ($0)
    expect(items[0]!.textContent).toContain('Agent #1');
  });

  it('renders warnings callout when warnings are present', () => {
    vi.mocked(useEstimateFlowCostModule.useEstimateFlowCost).mockReturnValue({
      mutate: vi.fn(),
      data: {
        perVertex: [
          {
            vertexId: 'agent',
            componentName: 'agent',
            lowUsd: '0.001000',
            expectedUsd: '0.005000',
            highUsd: '2.300000',
            resolvedModelId: 'claude-opus-4-7',
            llmVendor: 'anthropic',
            inputTokens: '1000',
            outputTokens: '4096',
          },
        ],
        total: { lowUsd: '0.001000', expectedUsd: '0.005000', highUsd: '2.300000' },
        warnings: [
          'Agent vertex agent: no LlmComponent connected; cost not estimated',
          'Flow contains Loop components; cost shown is per single iteration.',
        ],
      },
      missingSampleVertexIds: [],
      isPending: false,
      error: undefined,
    } as unknown as EstimateHookResult);

    render(<CostEstimateView orgId="o1" flowId="f1" flowData={noopFlow} />, { wrapper });

    expect(screen.getByText(/no LlmComponent connected/)).toBeDefined();
    expect(screen.getByText(/cost shown is per single iteration/)).toBeDefined();
  });

  it('renders missing-sample callout when missingSampleVertexIds is non-empty', () => {
    vi.mocked(useEstimateFlowCostModule.useEstimateFlowCost).mockReturnValue({
      mutate: vi.fn(),
      data: undefined,
      missingSampleVertexIds: ['trigger_v1'],
      isPending: false,
      error: undefined,
    } as unknown as EstimateHookResult);

    render(<CostEstimateView orgId="o1" flowId="f1" flowData={noopFlow} />, { wrapper });

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toMatch(/Provide sample data for/);
  });

  it('renders <CostEstimator /> for vertices that have llmVendor + tokens', () => {
    vi.mocked(useEstimateFlowCostModule.useEstimateFlowCost).mockReturnValue({
      mutate: vi.fn(),
      data: {
        perVertex: [
          {
            vertexId: 'agent',
            componentName: 'agent',
            lowUsd: '0.001000',
            expectedUsd: '0.005000',
            highUsd: '2.300000',
            resolvedModelId: 'claude-opus-4-7',
            llmVendor: 'anthropic',
            inputTokens: '1000',
            outputTokens: '4096',
          },
          { vertexId: 'llm', componentName: 'llm', lowUsd: '0.000000', expectedUsd: '0.000000', highUsd: '0.000000', resolvedModelId: null },
        ],
        total: { lowUsd: '0.001000', expectedUsd: '0.005000', highUsd: '2.300000' },
        warnings: [],
      },
      missingSampleVertexIds: [],
      isPending: false,
      error: undefined,
    } as unknown as EstimateHookResult);

    render(<CostEstimateView orgId="o1" flowId="f1" flowData={noopFlow} />, { wrapper });
    const stub = screen.getByTestId('cost-estimator-stub');
    expect(stub.textContent).toContain('orgId=o1');
    expect(stub.textContent).toContain('llm=anthropic');
    expect(stub.textContent).toContain('model=claude-opus-4-7');
  });

  it('skips <CostEstimator /> for vertices missing llmVendor or tokens', () => {
    // The 'llm' vertex has no llmVendor, so no CostEstimator should render
    // for it. Only one stub should appear (the 'agent' row).
    vi.mocked(useEstimateFlowCostModule.useEstimateFlowCost).mockReturnValue({
      mutate: vi.fn(),
      data: {
        perVertex: [
          {
            vertexId: 'agent',
            componentName: 'agent',
            lowUsd: '0.001000',
            expectedUsd: '0.005000',
            highUsd: '2.300000',
            resolvedModelId: 'claude-opus-4-7',
            llmVendor: 'anthropic',
            inputTokens: '1000',
            outputTokens: '4096',
          },
          { vertexId: 'llm', componentName: 'llm', lowUsd: '0.000000', expectedUsd: '0.000000', highUsd: '0.000000', resolvedModelId: null },
        ],
        total: { lowUsd: '0.001000', expectedUsd: '0.005000', highUsd: '2.300000' },
        warnings: [],
      },
      missingSampleVertexIds: [],
      isPending: false,
      error: undefined,
    } as unknown as EstimateHookResult);

    render(<CostEstimateView orgId="o1" flowId="f1" flowData={noopFlow} />, { wrapper });
    expect(screen.getAllByTestId('cost-estimator-stub')).toHaveLength(1);
  });
});
