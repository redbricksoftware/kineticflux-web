import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import { useVertexResults, vertexResultsRefetchInterval } from '../useVertexResults';
import type { FlowRunVertexResultRow } from '../useVertexResults';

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

describe('useVertexResults', () => {
  it('returns vertex results on success', async () => {
    const mockResults = [
      { flowRunVertexResultId: 'vr-1', vertexId: 'v1', status: 'BUILT', flowRunId: 'run-1' },
      { flowRunVertexResultId: 'vr-2', vertexId: 'v2', status: 'FAILED', flowRunId: 'run-1' },
    ];
    vi.mocked(client.get).mockResolvedValueOnce({ data: mockResults });

    const { result } = renderHook(
      () => useVertexResults('org-1', 'run-1'),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.get).toHaveBeenCalledWith(
      '/organizations/org-1/runs/run-1/vertex-results',
    );
    expect(result.current.data).toHaveLength(2);
    expect(result.current.data?.[0]!.vertexId).toBe('v1');
  });

  it('is disabled when orgId is empty', () => {
    const { result } = renderHook(
      () => useVertexResults('', 'run-1'),
      { wrapper },
    );

    expect(result.current.isLoading).toBe(false);
    expect(client.get).not.toHaveBeenCalled();
  });

  it('is disabled when flowRunId is empty', () => {
    const { result } = renderHook(
      () => useVertexResults('org-1', ''),
      { wrapper },
    );

    expect(result.current.isLoading).toBe(false);
    expect(client.get).not.toHaveBeenCalled();
  });

  it('propagates errors', async () => {
    const err = new Error('Network error');
    vi.mocked(client.get).mockRejectedValueOnce(err);

    const { result } = renderHook(
      () => useVertexResults('org-1', 'run-1'),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBe(err);
  });

  // RES-WEB-3b: the canvas's resync fallback needs its OWN polling cadence
  // (poll every few seconds while SSE is down) rather than the default
  // pendingEventSync-only policy — an explicit refetchInterval must override it.
  it('honors an explicit refetchInterval override instead of the default pendingEventSync policy', async () => {
    vi.mocked(client.get).mockResolvedValue({ data: [] });
    const refetchInterval = vi.fn(() => false as const);

    renderHook(
      () => useVertexResults('org-1', 'run-1', { refetchInterval }),
      { wrapper },
    );

    await waitFor(() => expect(client.get).toHaveBeenCalled());
    expect(refetchInterval).toHaveBeenCalled();
  });

  // BUG-QA-5 follow-up: svc's additive pendingEventSync flag must survive the
  // round trip untouched — this is the wire contract useRunSnapshot builds on.
  it('passes the pendingEventSync flag through on the fetched rows', async () => {
    const mockResults = [
      { flowRunVertexResultId: 'vr-1', vertexId: 'v1', status: 'BUILDING', flowRunId: 'run-1', pendingEventSync: true },
    ];
    vi.mocked(client.get).mockResolvedValueOnce({ data: mockResults });

    const { result } = renderHook(
      () => useVertexResults('org-1', 'run-1'),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.[0]!.pendingEventSync).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// vertexResultsRefetchInterval — the pure decision function used by the query
// (same pattern as runsRefetchInterval in runStatus.ts)
// ---------------------------------------------------------------------------

describe('vertexResultsRefetchInterval', () => {
  function row(overrides: Partial<FlowRunVertexResultRow>): FlowRunVertexResultRow {
    return { flowRunVertexResultId: 'vr', vertexId: 'v1', status: 'BUILT', ...overrides } as FlowRunVertexResultRow;
  }

  it('returns the poll interval when any row is still pendingEventSync', () => {
    expect(
      vertexResultsRefetchInterval([row({ pendingEventSync: true }), row({ pendingEventSync: false })], 99),
    ).toBe(3000);
  });

  it('returns false when no row is pendingEventSync', () => {
    expect(vertexResultsRefetchInterval([row({ pendingEventSync: false }), row({})], 1)).toBe(false);
  });

  // web-056-01: svc writes the last rows a moment after the run has ended.
  it.each([
    ['no rows', []],
    ['a step that has not ended', [row({ status: 'BUILDING' as FlowRunVertexResultRow['status'] })]],
  ])('asks again for a while when a finished run has %s, and then takes that as the answer', (_name, rows) => {
    expect(vertexResultsRefetchInterval(rows, 1)).toBe(3000);
    expect(vertexResultsRefetchInterval(rows, 5)).toBe(false);
  });

  it('returns false for undefined (not yet loaded)', () => {
    expect(vertexResultsRefetchInterval(undefined, 0)).toBe(false);
  });

  it('treats a missing pendingEventSync field (pre-field server) as false, not pending', () => {
    expect(vertexResultsRefetchInterval([row({})], 1)).toBe(false);
  });
});
