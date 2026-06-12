import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import type { Flow } from '@kineticflux/shared-dto/runs/flow.entity';

const mockFlow: Flow = {
  flowId: 'flow-1',
  organizationId: 'org-1',
  name: 'Renamed',
  description: 'New description',
  isActive: true,
  basedOnTemplateId: null,
  data: {},
  createdAt: null,
  updatedAt: null,
} as unknown as Flow;

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

import { client } from '@/api/client';
import { useUpdateFlowInfo } from '../useUpdateFlowInfo';

beforeEach(() => {
  vi.clearAllMocks();
});

function makeQC() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

describe('useUpdateFlowInfo', () => {
  it('PATCHes /organizations/:orgId/flows/:flowId with name + description', async () => {
    vi.mocked(client.patch).mockResolvedValueOnce({ data: mockFlow });
    const qc = makeQC();
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: qc }, children);

    const { result } = renderHook(() => useUpdateFlowInfo('org-1', 'flow-1'), { wrapper });

    await act(async () => {
      result.current.mutate({ name: 'Renamed', description: 'New description' });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.patch).toHaveBeenCalledWith(
      '/organizations/org-1/flows/flow-1',
      { name: 'Renamed', description: 'New description' },
    );
  });

  it('passes description: null through unchanged', async () => {
    vi.mocked(client.patch).mockResolvedValueOnce({ data: { ...mockFlow, description: null } });
    const qc = makeQC();
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: qc }, children);

    const { result } = renderHook(() => useUpdateFlowInfo('org-1', 'flow-1'), { wrapper });

    await act(async () => {
      result.current.mutate({ name: 'A', description: null });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.patch).toHaveBeenCalledWith(
      '/organizations/org-1/flows/flow-1',
      { name: 'A', description: null },
    );
  });

  it('invalidates the flow query and the list query on success', async () => {
    vi.mocked(client.patch).mockResolvedValueOnce({ data: mockFlow });
    const qc = makeQC();
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: qc }, children);

    const { result } = renderHook(() => useUpdateFlowInfo('org-1', 'flow-1'), { wrapper });

    await act(async () => {
      result.current.mutate({ name: 'X', description: null });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['flow', 'org-1', 'flow-1'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['flows', 'org-1'] });
  });
});
