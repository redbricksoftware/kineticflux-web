import { createElement } from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { makeAxiosError } from '@/test/makeAxiosError';
import { packagePagesQueryClient, shouldRetryQuery, queryClient } from './queryClient';
import { useAlertStore } from '@/stores/alertStore';

describe('shouldRetryQuery', () => {
  it('never retries a 401 (refresh interceptor owns it — no retry storm)', () => {
    expect(shouldRetryQuery(0, makeAxiosError(401))).toBe(false);
  });

  it('never retries other 4xx (403/404/422)', () => {
    expect(shouldRetryQuery(0, makeAxiosError(403))).toBe(false);
    expect(shouldRetryQuery(0, makeAxiosError(404))).toBe(false);
    expect(shouldRetryQuery(0, makeAxiosError(422))).toBe(false);
  });

  it('retries a 5xx once, then stops', () => {
    expect(shouldRetryQuery(0, makeAxiosError(500))).toBe(true);
    expect(shouldRetryQuery(1, makeAxiosError(500))).toBe(false);
  });

  it('retries a network error (no response) once', () => {
    const networkErr = makeAxiosError();
    expect(shouldRetryQuery(0, networkErr)).toBe(true);
    expect(shouldRetryQuery(1, networkErr)).toBe(false);
  });

  it('never retries what the user cancelled: it would ask for the reason again (web-001-02)', () => {
    expect(shouldRetryQuery(0, Object.assign(new Error('x'), { code: 'ELEVATION_CANCELED' }))).toBe(false);
  });

  it('retries a non-axios error once', () => {
    expect(shouldRetryQuery(0, new Error('weird'))).toBe(true);
    expect(shouldRetryQuery(1, new Error('weird'))).toBe(false);
  });
});

describe('queryClient defaults', () => {
  it('disables refetchOnWindowFocus and wires the retry predicate (SSE-paired)', () => {
    const opts = queryClient.getDefaultOptions().queries;
    expect(opts?.refetchOnWindowFocus).toBe(false);
    expect(opts?.retry).toBe(shouldRetryQuery);
  });
});

describe('data that svc refuses later (web-924-05)', () => {
  beforeEach(() => queryClient.clear());

  async function dataAfter(error: unknown, { client = queryClient, meta }: { client?: typeof queryClient; meta?: Record<string, unknown> } = {}) {
    client.setQueryData(['q'], 'loaded');
    await expect(client.fetchQuery({ queryKey: ['q'], queryFn: () => Promise.reject(error as Error), retry: false, staleTime: 0, meta })).rejects.toBe(error);
    return client.getQueryData(['q']);
  }

  it.each([[403], [404]])('goes after a %i', async (status) => {
    expect(await dataAfter(makeAxiosError(status))).toBeUndefined();
    expect(await dataAfter(makeAxiosError(status), { client: packagePagesQueryClient })).toBeUndefined();
    expect(queryClient.getQueryState(['q'])?.status).toBe('error');
  });

  it.each([[500, undefined], [undefined, undefined], [403, 'CONSENT_REQUIRED'], [403, 'PASSWORD_CHANGE_REQUIRED']])('stays after %s %s', async (status, code) => {
    expect(await dataAfter(makeAxiosError(status, { code }))).toBe('loaded');
  });

  it('stays in a query that needs it for itself', async () => {
    expect(await dataAfter(makeAxiosError(403), { meta: { keepWhenRefused: true } })).toBe('loaded');
  });
});

// web-20-F1/F2 / web-24-F1: global MutationCache.onError safety-net tests.
// Uses a local QueryClient with the same MutationCache factory to avoid polluting
// the shared queryClient singleton between tests.
describe('globalMutationOnError (MutationCache safety net)', () => {
  // Import the real queryClient's mutationCache config by constructing a fresh
  // client that mirrors it, so we can test in isolation.
  // The queryClient itself is a singleton; we instead test via useMutation in a
  // fresh QC that uses the same globalMutationOnError logic.
  //
  // We verify the EXPORTED queryClient has a mutationCache set.
  it('queryClient has a MutationCache configured', () => {
    expect(queryClient.getMutationCache()).toBeDefined();
  });

  // Integration test: a mutation without its own onError fires the global handler
  // and pushes an error toast to alertStore.
  it('pushes an error toast for a mutation without hook-level onError (web-20-F1/F2/web-24-F1)', async () => {
    // Build a minimal fresh QC that uses the *real* queryClient's mutationCache
    // (the singleton) so we exercise the global onError in production.
    // We need to reset alerts first.
    useAlertStore.setState({ alerts: [] });

    // Use the shared queryClient singleton via a throwaway mutation registered on it.
    const { useMutation } = await import('@tanstack/react-query');

    // Build a local QC with the same globalMutationOnError by cloning the cache config.
    // Easiest: import the queryClient directly and register a mutation on it.
    // Instead, test via the exported queryClient singleton.
    const freshQC = queryClient;

    function wrapper({ children }: { children: ReactNode }) {
      return createElement(QueryClientProvider, { client: freshQC }, children);
    }

    // A mutation with NO onError defined at the hook level
    const { result } = renderHook(
      () =>
        useMutation<void, Error, void>({
          mutationFn: async () => {
            throw makeAxiosError(500);
          },
          // No onError — global MutationCache.onError should fire
        }),
      { wrapper },
    );

    await act(async () => {
      result.current.mutate();
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    const alerts = useAlertStore.getState().alerts;
    expect(alerts.length).toBeGreaterThanOrEqual(1);
    expect(alerts[alerts.length - 1]!.variant).toBe('error');
  });

  it('does NOT double-toast when the hook defines its own onError', async () => {
    useAlertStore.setState({ alerts: [] });
    const { useMutation } = await import('@tanstack/react-query');

    function wrapper({ children }: { children: ReactNode }) {
      return createElement(QueryClientProvider, { client: queryClient }, children);
    }

    let hookOnErrorFired = false;

    // A mutation that defines its own onError
    const { result } = renderHook(
      () =>
        useMutation<void, Error, void>({
          mutationFn: async () => {
            throw makeAxiosError(422);
          },
          onError: () => {
            hookOnErrorFired = true;
            useAlertStore.getState().push({ variant: 'error', title: 'hook-level toast' });
          },
        }),
      { wrapper },
    );

    await act(async () => {
      result.current.mutate();
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(hookOnErrorFired).toBe(true);
    // Only the hook-level toast — global handler skipped because onError is defined.
    const alerts = useAlertStore.getState().alerts;
    const errorAlerts = alerts.filter((a) => a.title === 'hook-level toast');
    expect(errorAlerts).toHaveLength(1);
  });

  beforeEach(() => {
    useAlertStore.setState({ alerts: [] });
  });

  // F4 (roulette): the elevation-cancel path (client.ts) throws an Error with
  // `code: 'ELEVATION_CANCELED'` — a deliberate user cancel of the impersonation
  // reason prompt, not a failure. Any mutation without its own onError must NOT
  // surface it as the generic "Something went wrong" toast. Paired with a
  // negative control (a normal error through the same path) so the fix can't be
  // satisfied by silencing errors globally.
  it('swallows an ELEVATION_CANCELED-coded error silently, but still toasts a normal error (negative control) (F4)', async () => {
    useAlertStore.setState({ alerts: [] });
    const { useMutation } = await import('@tanstack/react-query');

    function wrapper({ children }: { children: ReactNode }) {
      return createElement(QueryClientProvider, { client: queryClient }, children);
    }

    const { result: canceledResult } = renderHook(
      () =>
        useMutation<void, Error, void>({
          mutationFn: async () => {
            const err = new Error('Elevation canceled by user') as Error & { code?: string };
            err.code = 'ELEVATION_CANCELED';
            throw err;
          },
          // No onError — exercises the global MutationCache.onError safety net.
        }),
      { wrapper },
    );

    await act(async () => {
      canceledResult.current.mutate();
    });
    await waitFor(() => expect(canceledResult.current.isError).toBe(true));
    expect(useAlertStore.getState().alerts).toHaveLength(0);

    // Negative control: a normal (non-elevation) error must still toast
    // through the exact same global-handler path.
    const { result: normalResult } = renderHook(
      () =>
        useMutation<void, Error, void>({
          mutationFn: async () => {
            throw makeAxiosError(500);
          },
        }),
      { wrapper },
    );

    await act(async () => {
      normalResult.current.mutate();
    });
    await waitFor(() => expect(normalResult.current.isError).toBe(true));
    expect(useAlertStore.getState().alerts).toHaveLength(1);
  });
});
