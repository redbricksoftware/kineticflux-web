import {
  fetchEventSource,
  EventStreamContentType,
  type EventSourceMessage,
} from '@microsoft/fetch-event-source';
import { useAuthStore } from '@/auth/authStore';

// Shared refresh-aware SSE wrapper.
//
// `@microsoft/fetch-event-source` snapshots the headers (`Object.assign({},
// inputHeaders)`) ONCE and reuses its private copy on every reconnect. So a
// caller that passes `headers` once and refreshes the token on 401 still
// reconnects with the STALE Bearer — the 1Hz 401/refresh loop the audit found.
//
// Mutating the caller's object does NOT reach the library's private copy, so we
// inject the access token at request time via a custom `fetch` wrapper that
// reads the LIVE token from the auth store on every (re)connect. On 401 onopen
// we refresh and throw RetriableError; the library retries via create(), our
// fetch reads the now-fresh token, and the loop is broken. Last-Event-ID is
// managed by the library itself (it writes the cursor into its header copy).
//
// `RetriableError` -> library applies its capped exponential backoff and
// reconnects. `FatalError` -> propagates out of fetchEventSource and stops the
// stream (no reconnect storm).

export class RetriableError extends Error {}
export class FatalError extends Error {}

/**
 * Inspect the SSE open response and decide retry/fatal/ok. On 401 it refreshes
 * the access token and mutates `headers.Authorization` in place so the retry
 * uses the fresh token.
 */
export async function handleAuthedOpen(
  res: Response,
  headers: Record<string, string>,
  refresh: () => Promise<string>,
): Promise<void> {
  const contentType = res.headers?.get('content-type') ?? '';
  if (res.ok && contentType.includes(EventStreamContentType)) return;
  if (res.ok) {
    // 200 with the wrong content type usually means the request hit the SPA
    // shell (proxy misconfig) instead of the SSE backend. Fatal — retrying
    // would loop forever against the same misroute.
    throw new FatalError(`SSE wrong content-type: ${contentType || '(none)'}`);
  }
  if (res.status === 401) {
    let token: string;
    try {
      token = await refresh();
    } catch {
      // A failed refresh means the session is genuinely dead. Surface as fatal
      // so we do not reconnect-loop against a 401 we can never satisfy.
      throw new FatalError('SSE refresh failed');
    }
    headers.Authorization = `Bearer ${token}`;
    throw new RetriableError(`auth refreshed, retry`);
  }
  if (res.status >= 400 && res.status < 500) {
    throw new FatalError(`SSE rejected: ${res.status}`);
  }
  // 5xx / other — transient; let the library back off and reconnect.
  throw new RetriableError(`SSE non-OK: ${res.status}`);
}

export interface AuthenticatedFetchEventSourceOptions {
  signal: AbortSignal;
  onmessage: (ev: EventSourceMessage) => void;
  /** Mirror fetch-event-source's onerror: throw to stop, return to retry. */
  onerror?: (err: unknown) => number | null | undefined | void;
  onclose?: () => void;
  /**
   * When true, a clean end-of-stream reconnects instead of resolving. The
   * library resolves on clean close by default; callers that expect a
   * long-lived stream (health, run events) set this to keep listening.
   */
  reconnectOnClose?: boolean;
  /** Called once a stream becomes connected (res.ok event-stream). */
  onConnected?: () => void;
  /** Keep streaming while the tab is hidden (default true). */
  openWhenHidden?: boolean;
  /** Extra headers (merged with Accept + Authorization). */
  extraHeaders?: Record<string, string>;
  /**
   * Returns the latest Last-Event-ID to resume from. Seeded into the initial
   * request; after that the library tracks the cursor itself.
   */
  getLastEventId?: () => string | null;
  /** Override the refresh function (tests). Defaults to the auth store. */
  refresh?: () => Promise<string>;
  /** Override the access-token getter (tests). Defaults to the auth store. */
  getAccessToken?: () => string | null;
  /** Override fetch (tests). Defaults to window.fetch. */
  fetchImpl?: typeof fetch;
}

/**
 * Open an authenticated SSE stream that survives access-token rotation. Returns
 * the underlying `fetchEventSource` promise (resolves on close/abort).
 */
export function authenticatedFetchEventSource(
  url: string,
  opts: AuthenticatedFetchEventSourceOptions,
): Promise<void> {
  const refresh = opts.refresh ?? (() => useAuthStore.getState().refreshAccessToken());
  const getAccessToken = opts.getAccessToken ?? (() => useAuthStore.getState().accessToken);
  const baseFetch = opts.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));

  const headers: Record<string, string> = {
    Accept: EventStreamContentType,
    ...opts.extraHeaders,
  };
  const initialToken = getAccessToken();
  if (initialToken) headers.Authorization = `Bearer ${initialToken}`;
  const initialLastEventId = opts.getLastEventId?.();
  if (initialLastEventId) headers['Last-Event-ID'] = initialLastEventId;

  // The library snapshots headers once and reuses its private copy on retry, so
  // we inject the live token at request time. This is what actually defeats the
  // stale-Bearer reconnect loop (mutating the caller's object does not reach the
  // library's copy). handleAuthedOpen still mutates `headers` as a belt-and-
  // suspenders for any future library version that re-reads it.
  const authedFetch: typeof fetch = (input, init) => {
    const token = getAccessToken();
    const mergedHeaders = new Headers(init?.headers);
    if (token) mergedHeaders.set('Authorization', `Bearer ${token}`);
    return baseFetch(input, { ...init, headers: mergedHeaders });
  };

  return fetchEventSource(url, {
    signal: opts.signal,
    openWhenHidden: opts.openWhenHidden ?? true,
    headers,
    fetch: authedFetch,
    async onopen(res) {
      await handleAuthedOpen(res, headers, refresh);
      opts.onConnected?.();
    },
    onmessage: opts.onmessage,
    onerror(err) {
      if (err instanceof FatalError) throw err;
      return opts.onerror?.(err);
    },
    onclose() {
      opts.onclose?.();
      if (opts.reconnectOnClose) {
        // Throwing routes back into the library's retry path (create()).
        throw new RetriableError('stream closed; reconnect');
      }
    },
  });
}
