import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import { useVertexInput } from '../useVertexInput';
import type { VertexStatus } from '@/pages/FlowsCanvasPage/runs/runStatus';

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
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return createElement(QueryClientProvider, { client: qc }, children);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useVertexInput', () => {
  it('fetches the vertex input when enabled', async () => {
    vi.mocked(client.get).mockResolvedValueOnce({
      data: { input: { hello: 'world' } },
    });

    const { result } = renderHook(
      () =>
        useVertexInput({
          orgId: 'o',
          flowRunId: 'r',
          vertexId: 'v',
          status: 'built',
          enabled: true,
        }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.input).toEqual({ hello: 'world' });
    expect(client.get).toHaveBeenCalledWith(
      '/organizations/o/runs/r/vertices/v/input',
    );
  });

  it('does not fetch when enabled is false', () => {
    const { result } = renderHook(
      () =>
        useVertexInput({
          orgId: 'o',
          flowRunId: 'r',
          vertexId: 'v',
          status: undefined,
          enabled: false,
        }),
      { wrapper },
    );

    expect(result.current.fetchStatus).toBe('idle');
    expect(client.get).not.toHaveBeenCalled();
  });

  it('does not fetch when flowRunId is null', () => {
    const { result } = renderHook(
      () =>
        useVertexInput({
          orgId: 'o',
          flowRunId: null,
          vertexId: 'v',
          status: undefined,
          enabled: true,
        }),
      { wrapper },
    );

    expect(result.current.fetchStatus).toBe('idle');
    expect(client.get).not.toHaveBeenCalled();
  });

  it('does not fetch when vertexId is null', () => {
    const { result } = renderHook(
      () =>
        useVertexInput({
          orgId: 'o',
          flowRunId: 'r',
          vertexId: null,
          status: undefined,
          enabled: true,
        }),
      { wrapper },
    );

    expect(result.current.fetchStatus).toBe('idle');
    expect(client.get).not.toHaveBeenCalled();
  });

  it('propagates errors', async () => {
    const err = new Error('Network error');
    vi.mocked(client.get).mockRejectedValueOnce(err);

    const { result } = renderHook(
      () =>
        useVertexInput({
          orgId: 'o',
          flowRunId: 'r',
          vertexId: 'v',
          status: 'failed',
          enabled: true,
        }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBe(err);
  });

  it('includes status in the query key for cache invalidation', async () => {
    vi.mocked(client.get).mockResolvedValue({
      data: { input: { step: 1 } },
    });

    const { result, rerender } = renderHook(
      ({ status }: { status: string }) =>
        useVertexInput({
          orgId: 'o',
          flowRunId: 'r',
          vertexId: 'v',
          status: status as VertexStatus,
          enabled: true,
        }),
      { wrapper, initialProps: { status: 'built' } },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const firstCallCount = vi.mocked(client.get).mock.calls.length;

    rerender({ status: 'failed' });

    await waitFor(() =>
      expect(vi.mocked(client.get).mock.calls.length).toBeGreaterThan(firstCallCount),
    );
  });
});
