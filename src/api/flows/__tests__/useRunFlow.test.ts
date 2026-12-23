import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import { useRunFlow } from '../useRunFlow';
import { useAlertStore } from '@/stores/alertStore';
import { makeAxiosError } from '@/test/makeAxiosError';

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
  return createElement(QueryClientProvider, { client: qc }, children);
}

beforeEach(() => {
  vi.clearAllMocks();
  useAlertStore.setState({ alerts: [] });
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

  it('has only the lists of runs asked for again on success (web-005-08)', async () => {
    vi.mocked(client.post).mockResolvedValueOnce({ data: { flowRunId: 'run-xyz' } });

    const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const keys = [['runs', 'org-1', 50], ['flow', 'org-1', 'flow-1'], ['runs', 'org-2', 50]];
    keys.forEach((key) => qc.setQueryData(key, []));

    function qcWrapper({ children }: { children: ReactNode }) {
      return createElement(QueryClientProvider, { client: qc }, children);
    }

    const { result } = renderHook(() => useRunFlow('org-1', 'flow-1'), { wrapper: qcWrapper });

    await act(async () => {
      result.current.mutate({ inputs: {} });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(keys.map((key) => qc.getQueryState(key)!.isInvalidated)).toEqual([true, false, false]);
  });

  // web-20-F1 / web-20-F2: rejected run mutation must push an error toast via alertStore
  it('pushes an error toast when run creation fails with a 422 budget-cap error (web-20-F1)', async () => {
    const axiosErr = Object.assign(new Error('Budget exceeded'), {
      isAxiosError: true,
      response: { status: 422, data: { message: 'Monthly cap reached' } },
    });
    vi.mocked(client.post).mockRejectedValueOnce(axiosErr);

    const { result } = renderHook(() => useRunFlow('org-1', 'flow-1'), { wrapper });

    await act(async () => {
      result.current.mutate({ inputs: {}, mode: 'prod' });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    const alerts = useAlertStore.getState().alerts;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.variant).toBe('error');
    // messageFor maps 4xx non-auth to the server message or 'badRequest'; the 422 server
    // message 'Monthly cap reached' is passed through as a safe string.
    expect(alerts[0]!.title).toBeTruthy();
  });

  it('pushes an error toast when run creation fails with a 403 RBAC error (web-20-F1)', async () => {
    const axiosErr = Object.assign(new Error('Forbidden'), {
      isAxiosError: true,
      response: { status: 403, data: { message: 'Forbidden' } },
    });
    vi.mocked(client.post).mockRejectedValueOnce(axiosErr);

    const { result } = renderHook(() => useRunFlow('org-1', 'flow-1'), { wrapper });

    await act(async () => {
      result.current.mutate({ inputs: {}, mode: 'prod' });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    const alerts = useAlertStore.getState().alerts;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.variant).toBe('error');
  });

  it('pushes an error toast when run creation fails with a 5xx error (web-20-F1)', async () => {
    const axiosErr = Object.assign(new Error('Internal Server Error'), {
      isAxiosError: true,
      response: { status: 500, data: { message: 'Internal error' } },
    });
    vi.mocked(client.post).mockRejectedValueOnce(axiosErr);

    const { result } = renderHook(() => useRunFlow('org-1', 'flow-1'), { wrapper });

    await act(async () => {
      result.current.mutate({ inputs: {}, mode: 'test' });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    const alerts = useAlertStore.getState().alerts;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.variant).toBe('error');
    // No `code` on the body, so the localized copy wins over the server's
    // internal wording (BUG-QA-4 must not start echoing Nest's default 500).
    expect(alerts[0]!.title).toBe('The server ran into a problem. Please try again shortly.');
  });

  // BUG-QA-4: the observed failure was a 503 BUDGET_CHECK_UNAVAILABLE whose body
  // carried a deliberate, actionable, user-facing message that the generic 5xx
  // copy threw away.
  //
  // web QA P2: svc's raw message is English-only, which violates the project's
  // every-user-facing-string-is-i18n rule — BUDGET_CHECK_UNAVAILABLE now has a
  // translated `errors:budgetCheckUnavailable` key that must win over the raw
  // wire message. The server message below is deliberately DIFFERENT from the
  // en resource string, so this test can only pass if the localized key —
  // not the raw server text — is what reaches the toast.
  it('prefers the localized errors:budgetCheckUnavailable key over the raw server message', async () => {
    vi.mocked(client.post).mockRejectedValueOnce(
      makeAxiosError(503, {
        code: 'BUDGET_CHECK_UNAVAILABLE',
        message: 'raw svc wording that must NOT reach the toast',
        statusCode: 503,
      }),
    );

    const { result } = renderHook(() => useRunFlow('org-1', 'flow-1'), { wrapper });

    await act(async () => {
      result.current.mutate({ inputs: {}, mode: 'prod' });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    const alerts = useAlertStore.getState().alerts;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.title).toBe(
      'Billing service is temporarily unavailable — your credit balance could not be checked. Please try again in a moment.',
    );
    expect(alerts[0]!.title).not.toContain('raw svc wording');
  });

  // Negative control for the above: a structured code with NO translation
  // entry must still fall back to the raw server message (existing BUG-QA-4
  // behavior for every code that hasn't earned a localized key yet).
  it('falls back to the raw server message for a structured code with no localized key', async () => {
    vi.mocked(client.post).mockRejectedValueOnce(
      makeAxiosError(503, { code: 'SOME_OTHER_CODE', message: 'nope' }),
    );

    const { result } = renderHook(() => useRunFlow('org-1', 'flow-1'), { wrapper });

    await act(async () => {
      result.current.mutate({ inputs: {}, mode: 'prod' });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(useAlertStore.getState().alerts[0]!.title).toBe('nope');
  });

  it('keeps the run-failure toast on screen until dismissed (ttl null)', async () => {
    vi.mocked(client.post).mockRejectedValueOnce(makeAxiosError(503, { code: 'X', message: 'nope' }));

    const { result } = renderHook(() => useRunFlow('org-1', 'flow-1'), { wrapper });

    await act(async () => {
      result.current.mutate({ inputs: {}, mode: 'prod' });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    // A 4s auto-dismiss is why the QA sweep recorded this as "zero feedback".
    expect(useAlertStore.getState().alerts[0]!.ttl).toBeNull();
  });
});
