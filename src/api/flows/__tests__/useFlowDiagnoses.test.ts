import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import { FlowDiagnosisStatusENUM } from '@kineticflux/shared-dto/enums/flowDiagnosis.enum';

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
  },
}));

import { client } from '@/api/client';
import { useFlowDiagnoses, flowDiagnosesQueryKey } from '../useFlowDiagnoses';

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

const DIAGNOSES = [
  {
    diagnosisId: 'd1',
    organizationId: 'org1',
    flowId: 'flow1',
    flowRunId: 'run1',
    flowVersionId: null,
    errorSignature: 'sig',
    status: FlowDiagnosisStatusENUM.COMPLETED,
    failReason: null,
    summary: 'summary text',
    markdown: '# Diagnosis',
    model: 'claude-opus-4-8',
    inputTokens: '100',
    outputTokens: '200',
    costUsd: '0.01',
    standardFields: { createdDate: new Date('2026-07-24T12:00:00Z') },
  },
];

describe('useFlowDiagnoses', () => {
  it('fetches the flow diagnoses list', async () => {
    vi.mocked(client.get).mockResolvedValue({ data: DIAGNOSES });
    const qc = makeQC();

    const { result } = renderHook(() => useFlowDiagnoses('org1', 'flow1'), { wrapper: makeWrapper(qc) });

    await waitFor(() => expect(result.current.data).toEqual(DIAGNOSES));
    expect(client.get).toHaveBeenCalledWith('/organizations/org1/flows/flow1/diagnoses', undefined);
  });

  it('forwards the limit as a query param', async () => {
    vi.mocked(client.get).mockResolvedValue({ data: DIAGNOSES });
    const qc = makeQC();

    renderHook(() => useFlowDiagnoses('org1', 'flow1', { limit: 5 }), { wrapper: makeWrapper(qc) });

    await waitFor(() =>
      expect(client.get).toHaveBeenCalledWith('/organizations/org1/flows/flow1/diagnoses', { params: { limit: 5 } }),
    );
  });

  it('does not fetch when flowId is empty', () => {
    const qc = makeQC();

    const { result } = renderHook(() => useFlowDiagnoses('org1', ''), { wrapper: makeWrapper(qc) });

    expect(result.current.isFetching).toBe(false);
    expect(client.get).not.toHaveBeenCalled();
  });

  it('respects an enabled:false override', () => {
    const qc = makeQC();

    const { result } = renderHook(() => useFlowDiagnoses('org1', 'flow1', { enabled: false }), {
      wrapper: makeWrapper(qc),
    });

    expect(result.current.isFetching).toBe(false);
    expect(client.get).not.toHaveBeenCalled();
  });

  it('builds distinct query keys per limit', () => {
    expect(flowDiagnosesQueryKey('org1', 'flow1')).toEqual(['flows', 'org1', 'flow1', 'diagnoses', null]);
    expect(flowDiagnosesQueryKey('org1', 'flow1', 5)).toEqual(['flows', 'org1', 'flow1', 'diagnoses', 5]);
  });
});
