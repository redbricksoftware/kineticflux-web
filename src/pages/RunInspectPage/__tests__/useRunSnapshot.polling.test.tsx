import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { RunStatusENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { useRunSnapshot, isTerminalRunStatus } from '../useRunSnapshot';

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
import { makeAxiosError } from '@/test/makeAxiosError';

function wrap() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return Wrapper;
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ── isTerminalRunStatus unit tests ────────────────────────────────────────────

describe('isTerminalRunStatus', () => {
  it('returns true for SUCCEEDED', () => {
    expect(isTerminalRunStatus(RunStatusENUM.SUCCEEDED)).toBe(true);
  });

  it('returns true for FAILED', () => {
    expect(isTerminalRunStatus(RunStatusENUM.FAILED)).toBe(true);
  });

  it('returns true for CANCELLED', () => {
    expect(isTerminalRunStatus(RunStatusENUM.CANCELLED)).toBe(true);
  });

  it('returns true for TIMED_OUT', () => {
    expect(isTerminalRunStatus(RunStatusENUM.TIMED_OUT)).toBe(true);
  });

  it('returns false for RUNNING', () => {
    expect(isTerminalRunStatus(RunStatusENUM.RUNNING)).toBe(false);
  });

  it('returns false for QUEUED', () => {
    expect(isTerminalRunStatus(RunStatusENUM.QUEUED)).toBe(false);
  });

  it('returns false for undefined', () => {
    expect(isTerminalRunStatus(undefined)).toBe(false);
  });
});

// ── useRunSnapshot polling behaviour ─────────────────────────────────────────

describe('useRunSnapshot polling', () => {
  it('exposes isPolling=true while run is RUNNING', async () => {
    vi.mocked(client.get).mockResolvedValue({
      data: {
        flowRunId: 'r1',
        status: RunStatusENUM.RUNNING,
        flowId: 'f1',
        flowSnapshot: null,
      },
    });

    const { result } = renderHook(
      () => useRunSnapshot('org-1', 'r1'),
      { wrapper: wrap() },
    );

    await waitFor(() =>
      expect(result.current.flowRun?.status).toBe(RunStatusENUM.RUNNING),
    );

    expect(result.current.isPolling).toBe(true);
  });

  it('exposes isPolling=true while run is QUEUED', async () => {
    vi.mocked(client.get).mockResolvedValue({
      data: {
        flowRunId: 'r2',
        status: RunStatusENUM.QUEUED,
        flowId: 'f1',
        flowSnapshot: null,
      },
    });

    const { result } = renderHook(
      () => useRunSnapshot('org-1', 'r2'),
      { wrapper: wrap() },
    );

    await waitFor(() =>
      expect(result.current.flowRun?.status).toBe(RunStatusENUM.QUEUED),
    );

    expect(result.current.isPolling).toBe(true);
  });

  it('isPolling=false once run reaches SUCCEEDED', async () => {
    // First call: run query returns SUCCEEDED; second call: vertex-results
    vi.mocked(client.get)
      .mockResolvedValueOnce({
        data: {
          flowRunId: 'r3',
          status: RunStatusENUM.SUCCEEDED,
          flowId: 'f1',
          flowSnapshot: null,
        },
      })
      .mockResolvedValue({ data: [] });

    const { result } = renderHook(
      () => useRunSnapshot('org-1', 'r3'),
      { wrapper: wrap() },
    );

    await waitFor(() =>
      expect(result.current.flowRun?.status).toBe(RunStatusENUM.SUCCEEDED),
    );

    expect(result.current.isPolling).toBe(false);
  });

  it('isPolling=false once run reaches FAILED', async () => {
    vi.mocked(client.get)
      .mockResolvedValueOnce({
        data: {
          flowRunId: 'r4',
          status: RunStatusENUM.FAILED,
          flowId: 'f1',
          flowSnapshot: null,
        },
      })
      .mockResolvedValue({ data: [] });

    const { result } = renderHook(
      () => useRunSnapshot('org-1', 'r4'),
      { wrapper: wrap() },
    );

    await waitFor(() =>
      expect(result.current.flowRun?.status).toBe(RunStatusENUM.FAILED),
    );

    expect(result.current.isPolling).toBe(false);
  });

  it('isPolling=false before any data arrives (no run loaded yet)', () => {
    // Never resolves — query stays loading
    vi.mocked(client.get).mockImplementation(() => new Promise(() => {}));

    const { result } = renderHook(
      () => useRunSnapshot('org-1', 'r5'),
      { wrapper: wrap() },
    );

    // No data → isPolling must be false (we don't know the status yet)
    expect(result.current.isPolling).toBe(false);
    expect(result.current.isLoading).toBe(true);
  });

  it.each([
    ['a run that is not there', () => Promise.reject(makeAxiosError(404)), 1],
    ['one that cannot be loaded at all', () => Promise.reject(makeAxiosError(500)), 1],
    ['one that may not be seen any more', () => (vi.mocked(client.get).mock.calls.length === 1 ? Promise.resolve({ data: { flowRunId: 'r', status: 'RUNNING' } }) : Promise.reject(makeAxiosError(403))), 2],
  ])('does not ask for %s for ever (web-056-04)', async (_, answer, calls) => {
    vi.useFakeTimers();
    vi.mocked(client.get).mockImplementation(answer as never);
    const { result } = renderHook(() => useRunSnapshot('org-1', 'r'), { wrapper: wrap() });
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    vi.useRealTimers();
    expect(result.current.error).not.toBeNull();
    expect(result.current.isLoading).toBe(false);
    expect(client.get).toHaveBeenCalledTimes(calls);
  });

  it('asks again for the results that could not be fetched', async () => {
    let up = false;
    vi.mocked(client.get).mockImplementation(((url: string) =>
      url.endsWith('/vertex-results')
        ? up ? Promise.resolve({ data: [], headers: { 'x-results-truncated': 'true' } }) : Promise.reject(makeAxiosError(500))
        : Promise.resolve({ data: { flowRunId: 'r', status: 'SUCCEEDED' } })) as never);
    const { result } = renderHook(() => useRunSnapshot('org-1', 'r'), { wrapper: wrap() });
    await waitFor(() => expect(result.current.error).not.toBeNull());
    up = true;
    await act(() => result.current.refetch());
    await waitFor(() => expect(result.current).toMatchObject({ error: null, capped: true }));
  });

  it('vertex results are not fetched while run is non-terminal', async () => {
    vi.mocked(client.get).mockResolvedValue({
      data: {
        flowRunId: 'r6',
        status: RunStatusENUM.RUNNING,
        flowId: 'f1',
        flowSnapshot: null,
      },
    });

    const { result } = renderHook(
      () => useRunSnapshot('org-1', 'r6'),
      { wrapper: wrap() },
    );

    await waitFor(() =>
      expect(result.current.flowRun?.status).toBe(RunStatusENUM.RUNNING),
    );

    // Only the run endpoint should have been called, not vertex-results
    const calls = vi.mocked(client.get).mock.calls.map((c) => c[0] as string);
    const vertexResultsCalls = calls.filter((url) =>
      url.includes('vertex-results'),
    );
    expect(vertexResultsCalls).toHaveLength(0);
  });

  it('vertex results ARE fetched once run is terminal', async () => {
    const mockResults = [
      { flowRunVertexResultId: 'vr-1', vertexId: 'v1', status: 'BUILT', flowRunId: 'r7' },
    ];

    vi.mocked(client.get)
      .mockResolvedValueOnce({
        data: {
          flowRunId: 'r7',
          status: RunStatusENUM.SUCCEEDED,
          flowId: 'f1',
          flowSnapshot: null,
        },
      })
      .mockResolvedValueOnce({ data: mockResults });

    const { result } = renderHook(
      () => useRunSnapshot('org-1', 'r7'),
      { wrapper: wrap() },
    );

    await waitFor(() => expect(result.current.vertexResults).toHaveLength(1));

    expect(result.current.isPolling).toBe(false);
    expect(result.current.truncated).toBe(false);
  });
});
