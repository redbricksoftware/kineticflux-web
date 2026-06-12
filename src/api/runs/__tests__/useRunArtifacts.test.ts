import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import { useRunArtifacts, runArtifactsQueryKey } from '../useRunArtifacts';

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

import { client } from '@/api/client';

// A QueryClient shared across both hook renders so the second caller reads the
// cache populated by the first — this is the scenario the cache-poisoning bug
// manifests in.
let sharedQc: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return createElement(QueryClientProvider, { client: sharedQc }, children);
}

beforeEach(() => {
  vi.clearAllMocks();
  sharedQc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
});

const ROWS = [
  { runArtifactId: 'a-1', vertexId: 'v1', flowRunId: 'run-1' },
  { runArtifactId: 'a-2', vertexId: 'v2', flowRunId: 'run-1' },
  { runArtifactId: 'a-3', vertexId: 'v1', flowRunId: 'run-1' },
];

describe('useRunArtifacts', () => {
  it('caches the FULL unfiltered list so different vertexId callers each see their own rows', async () => {
    // The network is hit exactly once; the second caller reads the shared cache.
    vi.mocked(client.get).mockResolvedValue({ data: ROWS });

    // First caller filters to v1.
    const first = renderHook(
      () => useRunArtifacts('org-1', 'run-1', { vertexId: 'v1' }),
      { wrapper },
    );
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
    expect(first.result.current.data?.map((r) => r.runArtifactId)).toEqual([
      'a-1',
      'a-3',
    ]);

    // Second caller, different vertexId, reads from the same shared cache entry.
    // Pre-fix: the cache holds only v1's filtered rows, so v2 re-filters to [].
    const second = renderHook(
      () => useRunArtifacts('org-1', 'run-1', { vertexId: 'v2' }),
      { wrapper },
    );
    await waitFor(() => expect(second.result.current.isSuccess).toBe(true));
    expect(second.result.current.data?.map((r) => r.runArtifactId)).toEqual([
      'a-2',
    ]);

    // Network was called once; the cache is shared on (orgId, flowRunId).
    expect(client.get).toHaveBeenCalledTimes(1);

    // The cache entry itself must hold the COMPLETE unfiltered list.
    const cached = sharedQc.getQueryData(runArtifactsQueryKey('org-1', 'run-1'));
    expect(cached).toHaveLength(3);
  });

  it('returns all rows when no vertexId filter is supplied', async () => {
    vi.mocked(client.get).mockResolvedValue({ data: ROWS });

    const { result } = renderHook(
      () => useRunArtifacts('org-1', 'run-1'),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toHaveLength(3);
  });

  it('is disabled when orgId or flowRunId is empty', () => {
    const { result } = renderHook(() => useRunArtifacts('', 'run-1'), {
      wrapper,
    });
    expect(result.current.isLoading).toBe(false);
    expect(client.get).not.toHaveBeenCalled();
  });
});
