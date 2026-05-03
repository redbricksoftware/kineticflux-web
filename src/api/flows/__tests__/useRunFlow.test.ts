import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useRunFlow } from '../useRunFlow';

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

import { client } from '@/api/client';

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return QueryClientProvider({ client: qc, children });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useRunFlow', () => {
  it('POSTs to the plural /runs URL with inputs body and returns flowRunId', async () => {
    vi.mocked(client.post).mockResolvedValueOnce({ data: { flowRunId: 'run-abc' } });

    const { result } = renderHook(() => useRunFlow('org-1', 'flow-1'), { wrapper });

    await act(async () => {
      result.current.mutate({ inputs: {} });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.post).toHaveBeenCalledWith(
      '/organizations/org-1/flows/flow-1/runs',
      { inputs: {} },
    );
    expect(result.current.data?.flowRunId).toBe('run-abc');
  });

  it('throws AxiosError with status 409 and body code on FLOW_DISABLED conflict', async () => {
    const axiosErr = Object.assign(new Error('Conflict'), {
      isAxiosError: true,
      response: { status: 409, data: { code: 'FLOW_DISABLED' } },
    });
    vi.mocked(client.post).mockRejectedValueOnce(axiosErr);

    const { result } = renderHook(() => useRunFlow('org-1', 'flow-1'), { wrapper });

    await act(async () => {
      result.current.mutate({ inputs: {} });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    const err = result.current.error as { response?: { status: number; data: { code: string } } };
    expect(err?.response?.status).toBe(409);
    expect(err?.response?.data?.code).toBe('FLOW_DISABLED');
  });

  it('does not invalidate any query on success', async () => {
    vi.mocked(client.post).mockResolvedValueOnce({ data: { flowRunId: 'run-xyz' } });

    const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');

    function qcWrapper({ children }: { children: ReactNode }) {
      return QueryClientProvider({ client: qc, children });
    }

    const { result } = renderHook(() => useRunFlow('org-1', 'flow-1'), { wrapper: qcWrapper });

    await act(async () => {
      result.current.mutate({ inputs: {} });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(invalidateSpy).not.toHaveBeenCalled();
  });
});
