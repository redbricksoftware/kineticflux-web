import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import { useVertexPayload } from '../useVertexPayload';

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

// VERTEXFIX Task 6: iterationIndex must be OMITTED from the request for
// non-loop vertices (null/undefined) — svc now treats an explicit
// ?iterationIndex=0 as loop-iteration-0, which 404s for a vertex that only
// has a NULL-keyed row. Sending no param at all is the only way to reach the
// NULL-keyed row.
describe('useVertexPayload', () => {
  it('omits iterationIndex from the request when it is undefined (non-loop vertex, default)', async () => {
    vi.mocked(client.get).mockResolvedValueOnce({
      data: { inputPayload: { a: 1 }, outputPayload: null, payloadPurgedAt: null },
    });

    const { result } = renderHook(
      () =>
        useVertexPayload({
          orgId: 'o',
          flowRunId: 'r',
          vertexId: 'v',
          enabled: true,
        }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.get).toHaveBeenCalledWith('/organizations/o/runs/r/vertex-results/v/payload');
    expect(client.get).toHaveBeenCalledTimes(1);
  });

  it('omits iterationIndex from the request when it is explicitly null (non-loop vertex)', async () => {
    vi.mocked(client.get).mockResolvedValueOnce({
      data: { inputPayload: null, outputPayload: null, payloadPurgedAt: null },
    });

    const { result } = renderHook(
      () =>
        useVertexPayload({
          orgId: 'o',
          flowRunId: 'r',
          vertexId: 'v',
          iterationIndex: null,
          enabled: true,
        }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.get).toHaveBeenCalledWith('/organizations/o/runs/r/vertex-results/v/payload');
  });

  it('includes iterationIndex in the request params when it is a number (loop iteration)', async () => {
    vi.mocked(client.get).mockResolvedValueOnce({
      data: { inputPayload: null, outputPayload: { ok: true }, payloadPurgedAt: null },
    });

    const { result } = renderHook(
      () =>
        useVertexPayload({
          orgId: 'o',
          flowRunId: 'r',
          vertexId: 'v',
          iterationIndex: 2,
          enabled: true,
        }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.get).toHaveBeenCalledWith('/organizations/o/runs/r/vertex-results/v/payload', {
      params: { iterationIndex: 2 },
    });
  });

  it('includes iterationIndex=0 in the request params (loop iteration 0 is distinct from "absent")', async () => {
    vi.mocked(client.get).mockResolvedValueOnce({
      data: { inputPayload: null, outputPayload: { ok: true }, payloadPurgedAt: null },
    });

    const { result } = renderHook(
      () =>
        useVertexPayload({
          orgId: 'o',
          flowRunId: 'r',
          vertexId: 'v',
          iterationIndex: 0,
          enabled: true,
        }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.get).toHaveBeenCalledWith('/organizations/o/runs/r/vertex-results/v/payload', {
      params: { iterationIndex: 0 },
    });
  });

  // R2 — the only way to address one iteration of a NESTED loop, where several
  // rows share an iterationIndex.
  it('sends loopIterationPath alongside iterationIndex when the row has one', async () => {
    vi.mocked(client.get).mockResolvedValueOnce({
      data: { inputPayload: null, outputPayload: { ok: true }, payloadPurgedAt: null },
    });

    const { result } = renderHook(
      () =>
        useVertexPayload({
          orgId: 'o',
          flowRunId: 'r',
          vertexId: 'v',
          iterationIndex: 7,
          loopIterationPath: '2.0.7',
          enabled: true,
        }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.get).toHaveBeenCalledWith('/organizations/o/runs/r/vertex-results/v/payload', {
      params: { iterationIndex: 7, loopIterationPath: '2.0.7' },
    });
  });

  it('omits loopIterationPath when null, leaving svc on the iterationIndex fallback', async () => {
    vi.mocked(client.get).mockResolvedValueOnce({
      data: { inputPayload: null, outputPayload: null, payloadPurgedAt: null },
    });

    const { result } = renderHook(
      () =>
        useVertexPayload({
          orgId: 'o',
          flowRunId: 'r',
          vertexId: 'v',
          iterationIndex: 2,
          loopIterationPath: null,
          enabled: true,
        }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.get).toHaveBeenCalledWith('/organizations/o/runs/r/vertex-results/v/payload', {
      params: { iterationIndex: 2 },
    });
  });

  it('caches nested iterations separately — a shared iterationIndex must not share a cache entry', async () => {
    vi.mocked(client.get)
      .mockResolvedValueOnce({ data: { inputPayload: null, outputPayload: { which: '0.0' }, payloadPurgedAt: null } })
      .mockResolvedValueOnce({ data: { inputPayload: null, outputPayload: { which: '1.0' }, payloadPurgedAt: null } });

    const { result, rerender } = renderHook(
      ({ loopIterationPath }: { loopIterationPath: string }) =>
        useVertexPayload({
          orgId: 'o',
          flowRunId: 'r',
          vertexId: 'v',
          iterationIndex: 0, // identical across both — only the path differs
          loopIterationPath,
          enabled: true,
        }),
      { wrapper, initialProps: { loopIterationPath: '0.0' } },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.outputPayload).toEqual({ which: '0.0' });

    rerender({ loopIterationPath: '1.0' });

    await waitFor(() => expect(result.current.data?.outputPayload).toEqual({ which: '1.0' }));
    expect(client.get).toHaveBeenCalledTimes(2);
  });

  it('does not fetch when enabled is false', () => {
    const { result } = renderHook(
      () =>
        useVertexPayload({
          orgId: 'o',
          flowRunId: 'r',
          vertexId: 'v',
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
        useVertexPayload({
          orgId: 'o',
          flowRunId: null,
          vertexId: 'v',
          enabled: true,
        }),
      { wrapper },
    );

    expect(result.current.fetchStatus).toBe('idle');
    expect(client.get).not.toHaveBeenCalled();
  });

  it('distinguishes null and numeric iterationIndex in the query key (separate cache entries)', async () => {
    vi.mocked(client.get).mockResolvedValue({
      data: { inputPayload: null, outputPayload: null, payloadPurgedAt: null },
    });

    const { result, rerender } = renderHook(
      ({ iterationIndex }: { iterationIndex: number | null | undefined }) =>
        useVertexPayload({
          orgId: 'o',
          flowRunId: 'r',
          vertexId: 'v',
          iterationIndex,
          enabled: true,
        }),
      { wrapper, initialProps: { iterationIndex: null as number | null } },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const firstCallCount = vi.mocked(client.get).mock.calls.length;

    rerender({ iterationIndex: 1 });

    await waitFor(() =>
      expect(vi.mocked(client.get).mock.calls.length).toBeGreaterThan(firstCallCount),
    );
  });
});
