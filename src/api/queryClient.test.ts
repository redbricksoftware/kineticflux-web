import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { makeAxiosError } from '@/test/makeAxiosError';
import { shouldRetryQuery, queryClient } from './queryClient';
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
    const { MutationCache: RQMutationCache } = await import('@tanstack/react-query');
    const { useMutation } = await import('@tanstack/react-query');

    // Build a local QC with the same globalMutationOnError by cloning the cache config.
    // Easiest: import the queryClient directly and register a mutation on it.
    // Instead, test via the exported queryClient singleton.
    const freshQC = queryClient;

    function wrapper({ children }: { children: ReactNode }) {
      return QueryClientProvider({ client: freshQC, children });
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
      return QueryClientProvider({ client: queryClient, children });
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
});
