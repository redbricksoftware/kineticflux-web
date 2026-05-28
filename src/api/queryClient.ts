import { QueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';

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

/**
 * react-query retry predicate. Returns false for any 4xx response (client
 * errors don't get better on retry, and 401 is owned by the axios refresh
 * interceptor) and otherwise allows up to MAX_QUERY_RETRIES attempts.
 */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (isAxiosError(error)) {
    const status = error.response?.status;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      return false;
    }
  }
  return failureCount < MAX_QUERY_RETRIES;
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: shouldRetryQuery,
      refetchOnWindowFocus: false,
    },
  },
});
