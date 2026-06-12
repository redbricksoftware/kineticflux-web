import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { RunStatusENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { useRunSnapshot } from '../useRunSnapshot';

// ── API client mock ───────────────────────────────────────────────────────────

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

import { client } from '@/api/client';

function makeWrapper() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  // web-29-F7: use JSX element, not a bare function call, so React's normal
  // element creation/reconciliation path is used.
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe('useRunSnapshot', () => {
  it('returns loading state initially', () => {
    vi.mocked(client.get).mockImplementation(() => new Promise(() => {}));

    const { result } = renderHook(
      () => useRunSnapshot('org-1', 'run-1'),
      { wrapper: makeWrapper() },
    );

    expect(result.current.isLoading).toBe(true);
    expect(result.current.flowRun).toBeUndefined();
  });

  it('returns run and vertex results on success', async () => {
    const mockRun = {
      flowRunId: 'run-1',
      status: RunStatusENUM.SUCCEEDED,
      flowSnapshot: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
    };
    const mockResults = [
      { flowRunVertexResultId: 'vr-1', vertexId: 'v1', status: 'BUILT' },
    ];

    vi.mocked(client.get)
      .mockResolvedValueOnce({ data: mockRun })
      .mockResolvedValueOnce({ data: mockResults });

    const { result } = renderHook(
      () => useRunSnapshot('org-1', 'run-1'),
      { wrapper: makeWrapper() },
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.flowRun?.flowRunId).toBe('run-1');
    expect(result.current.vertexResults).toHaveLength(1);
    expect(result.current.truncated).toBe(false);
  });

  it('sets truncated=true for a terminal run with no vertex results', async () => {
    const mockRun = {
      flowRunId: 'run-old',
      status: RunStatusENUM.SUCCEEDED,
      flowSnapshot: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
    };

    vi.mocked(client.get)
      .mockResolvedValueOnce({ data: mockRun })
      .mockResolvedValueOnce({ data: [] });

    const { result } = renderHook(
      () => useRunSnapshot('org-1', 'run-old'),
      { wrapper: makeWrapper() },
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.truncated).toBe(true);
    expect(result.current.vertexResults).toHaveLength(0);
  });

  it('does not set truncated for a running run with no vertex results yet', async () => {
    const mockRun = {
      flowRunId: 'run-live',
      status: RunStatusENUM.RUNNING,
      flowSnapshot: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
    };

    vi.mocked(client.get)
      .mockResolvedValueOnce({ data: mockRun })
      .mockResolvedValueOnce({ data: [] });

    const { result } = renderHook(
      () => useRunSnapshot('org-1', 'run-live'),
      { wrapper: makeWrapper() },
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.truncated).toBe(false);
  });

  it('returns error when API fails', async () => {
    const err = new Error('Server error');
    vi.mocked(client.get).mockRejectedValue(err);

    const { result } = renderHook(
      () => useRunSnapshot('org-1', 'run-1'),
      { wrapper: makeWrapper() },
    );

    await waitFor(() => expect(result.current.error).toBeTruthy());
  });
});
