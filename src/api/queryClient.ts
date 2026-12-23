import { QueryClient, MutationCache, QueryCache, type Query } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import i18n from '@/i18n';
import { isRefusal, messageFor } from '@/lib/httpError';
import { forgetRefusal, hasUnsavedWork, holdWhileRunning, keepAfterRefusal, type KeptAfterRefusal } from '@/lib/unsavedWork';
import { useAlertStore } from '@/stores/alertStore';

// Many pages in this app are SSE-paired: a live EventSource pushes the
// authoritative updates while react-query holds the initial/replay snapshot.
// Two defaults matter for that pairing:
//
//  1. `retry` must NOT blindly re-fire on 4xx. A 401 means the access token
//     is stale — the axios client's refresh interceptor handles that on the
//     SAME request; a react-query retry on top would just race the refresh and
//     add a 401 storm. 403/404/422 won't recover from a retry either. Only
//     transient failures (network errors, 5xx) are worth one retry.
//  2. `refetchOnWindowFocus` is off. On SSE-paired pages the stream already
//     keeps data fresh, so a tab-focus refetch is redundant load (and on a
//     terminal/closed stream it can briefly flash stale-then-fresh). Pages
//     that genuinely want focus refetching can opt back in per-query.

const MAX_QUERY_RETRIES = 1;

export function isElevationCanceled(error: unknown): boolean {
  return (error as { code?: string } | null | undefined)?.code === 'ELEVATION_CANCELED';
}

/**
 * react-query retry predicate. Returns false for any 4xx response (client
 * errors don't get better on retry, and 401 is owned by the axios refresh
 * interceptor) and otherwise allows up to MAX_QUERY_RETRIES attempts.
 */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (isElevationCanceled(error)) return false;
  if (isAxiosError(error)) {
    const status = error.response?.status;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      return false;
    }
  }
  return failureCount < MAX_QUERY_RETRIES;
}

/**
 * Global mutation error sink. Fires for every mutation that does NOT define its
 * own hook-level `onError`. Mutations that define their own onError take
 * responsibility for the toast — this guard skips them to prevent a double-toast.
 *
 * Closes web-20-F1/F2 and web-24-F1 for any future mutation hook that forgets to
 * add error handling. Currently useRunFlow and useRunPartial each define their own
 * onError for run-specific messaging; this handles the long tail.
 */
function globalMutationOnError(error: unknown, _variables: unknown, _context: unknown, mutation: { options: { onError?: unknown } }): void {
  // Skip if the hook already defines its own error handler — let that handler take
  // responsibility for the user-facing message.
  if (mutation.options.onError != null) return;

  // F4 (roulette): client.ts's elevation-cancel path throws an Error coded
  // ELEVATION_CANCELED when an admin dismisses the impersonation reason
  // prompt — a deliberate user cancel, not a failure. Swallow it silently
  // rather than surfacing the generic "Something went wrong" toast.
  if (isElevationCanceled(error)) return;

  const t = i18n.t.bind(i18n);
  useAlertStore.getState().push({
    variant: 'error',
    title: messageFor(error, t),
  });
}

/**
 * A query keeps its data when a later request fails. That is of use in an outage, but what svc
 * refuses, or no longer has, may not stay on the screen or in the cache: the page then shows the
 * error, as after a first load (web-924-05). Not while something is on the screen that
 * cannot be fetched again (`hasUnsavedWork`): then it stays until that is done. `meta.keepWhenRefused` for a
 * query that needs the last answer for itself.
 */
export function newQueryCache(): QueryCache {
  const refused = new WeakMap<Query<unknown, unknown, unknown>, KeptAfterRefusal>();
  return new QueryCache({
    onError: (error, query) => {
      if (query.state.data === undefined || query.meta?.keepWhenRefused) return;
      let entry = refused.get(query);
      if (!entry) {
        // An outage does not take it away, but after a refusal it does not bring it back either.
        if (!isRefusal(error)) return;
        entry = {
          isShown: () => query.getObserversCount() > 0,
          retry: () => query.fetch(),
          // When it is being asked for again (after a save), the answer decides.
          drop: () => { if (query.state.fetchStatus === 'idle') query.setState({ data: undefined }); },
        };
        refused.set(query, entry);
      }
      if (hasUnsavedWork() && query.getObserversCount() > 0) keepAfterRefusal(entry);
      else query.setState({ data: undefined });
    },
    onSuccess: (_data, query) => {
      const entry = refused.get(query);
      if (!entry) return;
      refused.delete(query);
      forgetRefusal(entry);
    },
  });
}

export const queryClient = new QueryClient({
  queryCache: newQueryCache(),
  mutationCache: new MutationCache({ ...holdWhileRunning, onError: globalMutationOnError }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: shouldRetryQuery,
      refetchOnWindowFocus: false,
    },
  },
});

/**
 * For the pages that a package brings (token-svc-ui, eval-svc-ui): their forms show
 * their errors themselves, and their hooks cannot say so, so there is no global
 * alert. The same cached data, defaults and clearing as the app's own client.
 */
export const packagePagesQueryClient = new QueryClient({
  queryCache: queryClient.getQueryCache(),
  mutationCache: new MutationCache(holdWhileRunning),
  defaultOptions: queryClient.getDefaultOptions(),
});
