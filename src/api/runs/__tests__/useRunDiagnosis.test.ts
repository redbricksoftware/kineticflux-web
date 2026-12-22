import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import { FlowDiagnosisStatusENUM } from '@kineticflux/shared-dto/enums/flowDiagnosis.enum';
import { makeAxiosError } from '@/test/makeAxiosError';

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
  },
}));

import { client } from '@/api/client';
import { useRunDiagnosis, runDiagnosisQueryKey } from '../useRunDiagnosis';

beforeEach(() => {
  vi.clearAllMocks();
});

function makeQC() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function makeWrapper(qc: QueryClient) {
  return ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children);
}

const DIAGNOSIS = {
  relation: 'OWN',
  diagnosis: {
    diagnosisId: 'd1',
    organizationId: 'org1',
    flowId: 'flow1',
    flowRunId: 'run1',
    flowVersionId: null,
    errorSignature: 'sig',
    status: FlowDiagnosisStatusENUM.COMPLETED,
    failReason: null,
    summary: 'summary text',
    markdown: '# Diagnosis\n\nSome markdown.',
    model: 'claude-opus-5-6',
    inputTokens: '100',
    outputTokens: '200',
    costUsd: '0.01',
    standardFields: { createdDate: new Date('2026-07-24T12:00:00Z') },
  },
};

describe('useRunDiagnosis', () => {
  it('fetches the diagnosis and returns it as-is', async () => {
    vi.mocked(client.get).mockResolvedValue({ data: DIAGNOSIS });
    const qc = makeQC();

    const { result } = renderHook(() => useRunDiagnosis('org1', 'run1'), { wrapper: makeWrapper(qc) });

    await waitFor(() => expect(result.current.data).toEqual(DIAGNOSIS));
    expect(client.get).toHaveBeenCalledWith('/organizations/org1/runs/run1/diagnosis');
  });

  it('maps a 404 to null data, not a query error', async () => {
    vi.mocked(client.get).mockRejectedValue(makeAxiosError(404));
    const qc = makeQC();

    const { result } = renderHook(() => useRunDiagnosis('org1', 'run1'), { wrapper: makeWrapper(qc) });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
    expect(result.current.isError).toBe(false);
  });

  it('surfaces a non-404 error as a query error', async () => {
    vi.mocked(client.get).mockRejectedValue(makeAxiosError(500));
    const qc = makeQC();

    const { result } = renderHook(() => useRunDiagnosis('org1', 'run1'), { wrapper: makeWrapper(qc) });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });

  it('does not fetch when flowRunId is empty', () => {
    const qc = makeQC();

    const { result } = renderHook(() => useRunDiagnosis('org1', ''), { wrapper: makeWrapper(qc) });

    expect(result.current.isFetching).toBe(false);
    expect(client.get).not.toHaveBeenCalled();
  });

  it('respects an enabled:false override', () => {
    const qc = makeQC();

    const { result } = renderHook(() => useRunDiagnosis('org1', 'run1', { enabled: false }), {
      wrapper: makeWrapper(qc),
    });

    expect(result.current.isFetching).toBe(false);
    expect(client.get).not.toHaveBeenCalled();
  });

  it('builds the query key from orgId + flowRunId', () => {
    expect(runDiagnosisQueryKey('org1', 'run1')).toEqual(['runs', 'org1', 'run1', 'diagnosis']);
  });

  // AUTODIAG Task 7 review, Finding 2: DiagnosisPanel needs a way to poll
  // while a diagnosis is still generating (mirrors useRun.ts's
  // refetchInterval passthrough).
  it('forwards a refetchInterval option straight through to useQuery', async () => {
    vi.mocked(client.get).mockResolvedValue({ data: DIAGNOSIS });
    const qc = makeQC();
    const refetchInterval = vi.fn().mockReturnValue(3000);

    const { result } = renderHook(() => useRunDiagnosis('org1', 'run1', { refetchInterval }), {
      wrapper: makeWrapper(qc),
    });

    await waitFor(() => expect(result.current.data).toEqual(DIAGNOSIS));
    // TanStack Query calls the refetchInterval fn at least once after a
    // successful fetch to decide whether/when to schedule the next refetch.
    await waitFor(() => expect(refetchInterval).toHaveBeenCalled());
  });
});
