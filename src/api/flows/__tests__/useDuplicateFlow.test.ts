import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import type { Flow } from '@kineticflux/shared-dto/runs/flow.entity';
import { useDuplicateFlow } from '../useDuplicateFlow';

const mockCopy: Flow = {
  flowId: 'flow-copy',
  organizationId: 'org-1',
  name: 'My Flow (1)',
  description: null,
  isActive: true,
  basedOnTemplateId: null,
  data: {},
  createdAt: null,
  updatedAt: null,
} as unknown as Flow;

vi.mock('@/api/client', () => ({
  client: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

import { client } from '@/api/client';

function makeWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return function wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: qc }, children);
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useDuplicateFlow', () => {
  it('POSTs to /organizations/:orgId/flows/:flowId/duplicate', async () => {
    vi.mocked(client.post).mockResolvedValueOnce({ data: mockCopy });

    const { result } = renderHook(() => useDuplicateFlow('org-1'), { wrapper: makeWrapper() });
    await act(async () => {
      result.current.mutate('flow-1');
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.post).toHaveBeenCalledWith('/organizations/org-1/flows/flow-1/duplicate');
    expect(result.current.data).toEqual(mockCopy);
  });

  it('invalidates [flows, orgId] on success', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');
    vi.mocked(client.post).mockResolvedValueOnce({ data: mockCopy });

    const { result } = renderHook(() => useDuplicateFlow('org-1'), {
      wrapper: ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children),
    });
    await act(async () => {
      result.current.mutate('flow-1');
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['flows', 'org-1'] });
  });
});
