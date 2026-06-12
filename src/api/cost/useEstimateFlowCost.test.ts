import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';

vi.mock('@/api/client', () => ({
  client: {
    post: vi.fn(),
    get: vi.fn(),
  },
}));

import { client } from '@/api/client';
import { useEstimateFlowCost } from './useEstimateFlowCost';

beforeEach(() => {
  vi.clearAllMocks();
});

function makeQC() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

describe('useEstimateFlowCost', () => {
  it('returns happy path data', async () => {
    vi.mocked(client.post).mockResolvedValue({
      data: { perVertex: [], total: { lowUsd: '0.000000', expectedUsd: '0.000000', highUsd: '0.000000' }, warnings: [] },
    });
    const qc = makeQC();
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: qc }, children);

    const { result } = renderHook(() => useEstimateFlowCost(), { wrapper });

    await act(async () => {
      result.current.mutate({
        orgId: 'org', flowId: 'flow',
        body: { flowData: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } } as FlowGraph, sampleSizesByVertexId: {} },
      });
    });
    await waitFor(() => expect(result.current.data?.total.expectedUsd).toBe('0.000000'));
    expect(result.current.missingSampleVertexIds).toEqual([]);
  });

  it('captures 422 missingSampleVertexIds', async () => {
    vi.mocked(client.post).mockRejectedValue({
      response: { status: 422, data: { missingSampleVertexIds: ['v1'] } },
      isAxiosError: true,
    });
    const qc = makeQC();
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: qc }, children);

    const { result } = renderHook(() => useEstimateFlowCost(), { wrapper });

    await act(async () => {
      result.current.mutate({
        orgId: 'org', flowId: 'flow',
        body: { flowData: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } } as FlowGraph, sampleSizesByVertexId: {} },
      });
    });
    await waitFor(() => expect(result.current.missingSampleVertexIds).toEqual(['v1']));
    expect(result.current.data).toBeUndefined();
  });
});
