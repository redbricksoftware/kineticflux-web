import {
  fetchEventSource,
  EventStreamContentType,
  type EventSourceMessage,
} from '@microsoft/fetch-event-source';
import { useAuthStore } from '@/auth/authStore';

// Shared refresh-aware SSE wrapper.
//
// `@microsoft/fetch-event-source` copies the `headers` object once into a
// closure and reuses that SAME reference on every reconnect. So after a
// 401 -> refreshAccessToken() -> RetriableError, the library reconnects with
// whatever is in that object NOW. The fix is to mutate the headers object in
// place inside `onopen` (and to rebuild Last-Event-ID from a live getter) so
// the retry carries the fresh Bearer token instead of the stale snapshot that
// caused the 1Hz 401/refresh loop.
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
  /** Called once a stream becomes connected (res.ok event-stream). */
  onConnected?: () => void;
  /** Keep streaming while the tab is hidden (default true). */
  openWhenHidden?: boolean;
  /** Extra headers (merged with Accept + Authorization). */
  extraHeaders?: Record<string, string>;
  /**
   * Returns the latest Last-Event-ID to resume from. Re-read on every
   * (re)connect so reconnects resume from the newest event, not a snapshot.
   */
  getLastEventId?: () => string | null;
  /** Override the refresh function (tests). Defaults to the auth store. */
  refresh?: () => Promise<string>;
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

  // Built ONCE; the same reference is mutated in place on retry (see file note).
  const headers: Record<string, string> = {
    Accept: EventStreamContentType,
    ...opts.extraHeaders,
  };
  const token = useAuthStore.getState().accessToken;
  if (token) headers.Authorization = `Bearer ${token}`;

  return fetchEventSource(url, {
    signal: opts.signal,
    openWhenHidden: opts.openWhenHidden ?? true,
    headers,
    async onopen(res) {
      // Refresh the resume cursor + token on every (re)connect attempt.
      const lastEventId = opts.getLastEventId?.();
      if (lastEventId) headers['Last-Event-ID'] = lastEventId;
      await handleAuthedOpen(res, headers, refresh);
      opts.onConnected?.();
    },
    onmessage: opts.onmessage,
    onerror(err) {
      if (err instanceof FatalError) throw err;
      return opts.onerror?.(err);
    },
    onclose: opts.onclose,
  });
}
