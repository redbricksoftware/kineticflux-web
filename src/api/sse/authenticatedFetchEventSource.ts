import {
  fetchEventSource,
  EventStreamContentType,
  type EventSourceMessage,
} from '@microsoft/fetch-event-source';
import { useAuthStore } from '@/auth/authStore';
import { httpStatusOf } from '@/lib/httpError';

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
// `RetriableError` -> the wrapper's onerror computes a real capped exponential
// backoff (see computeBackoffMs) and returns it as the library's next retry
// interval. `FatalError` -> propagates out of fetchEventSource and stops the
// stream (no reconnect storm).

export class RetriableError extends Error {
  /** `retryAfterMs`: how long the server asked us to wait at least. */
  constructor(message: string, readonly retryAfterMs = 0) {
    super(message);
  }
}
export class FatalError extends Error {}

/**
 * WEB-SEC-002: caps consecutive (refresh-succeeded -> still-401) cycles. If
 * the 401 cause is NOT a stale token — e.g. a JWT_ACCESS_SECRET divergence
 * between svc and sse-gateway (fail-closed 401), or a gateway run/org
 * ownership 401 — refreshing never fixes it, and without a cap the stream
 * refreshes + reconnects once per second forever. After this many CONSECUTIVE
 * 401s (each one already following a successful refresh), handleAuthedOpen
 * gives up with a FatalError instead of refreshing again.
 */
export const MAX_CONSECUTIVE_AUTH_RETRIES = 3;

/** WEB-QUAL-006: base + ceiling for the real exponential backoff below. */
export const BASE_RETRY_INTERVAL_MS = 1000;
export const MAX_RETRY_INTERVAL_MS = 30_000;
/**
 * How long a stream has to stay open before the waits start from the beginning again. One
 * that closes at once, each time, would otherwise be opened every second (sse-gateway-003-04).
 */
export const STEADY_AFTER_MS = 10_000;

/**
 * Mutable counter threaded through repeated `handleAuthedOpen` calls across
 * reconnects of the SAME stream. Each `authenticatedFetchEventSource()` call
 * owns one instance so the cap is per-stream, not global.
 */
export interface AuthRetryState {
  consecutiveAuthRetries: number;
}

/**
 * Capped exponential backoff: 1s, 2s, 4s, 8s, ... up to MAX_RETRY_INTERVAL_MS.
 * `attempt` is the 1-based consecutive-failure count; values <= 1 collapse to
 * the base interval so a fresh stream's first retry is never zero/negative.
 *
 * Deliberately no jitter — the caller (a single browser tab reconnecting to
 * its own run/health stream) isn't part of a thundering herd the way a
 * server-side client pool would be, and a bare deterministic curve keeps
 * fake-timer tests exact instead of asserting on a random range.
 */
export function computeBackoffMs(attempt: number): number {
  const safeAttempt = Math.max(1, attempt);
  return Math.min(MAX_RETRY_INTERVAL_MS, BASE_RETRY_INTERVAL_MS * 2 ** (safeAttempt - 1));
}

/**
 * Inspect the SSE open response and decide retry/fatal/ok. On 401 it refreshes
 * the access token and mutates `headers.Authorization` in place so the retry
 * uses the fresh token — capped at MAX_CONSECUTIVE_AUTH_RETRIES consecutive
 * 401s (WEB-SEC-002). `authRetryState` defaults to a fresh per-call counter so
 * existing single-call callers/tests are unaffected; the real reconnect path
 * (`authenticatedFetchEventSource` below) always passes a state object that
 * persists across the stream's reconnects.
 */
export async function handleAuthedOpen(
  res: Response,
  headers: Record<string, string>,
  refresh: () => Promise<string>,
  authRetryState: AuthRetryState = { consecutiveAuthRetries: 0 },
): Promise<void> {
  const contentType = res.headers?.get('content-type') ?? '';
  if (res.ok && contentType.includes(EventStreamContentType)) {
    // A genuine successful connect means the session is healthy again —
    // forgive any earlier 401 cycles so a later transient blip gets its own
    // full retry budget instead of inheriting a stale count.
    authRetryState.consecutiveAuthRetries = 0;
    return;
  }
  if (res.ok) {
    // 200 with the wrong content type usually means the request hit the SPA
    // shell (proxy misconfig) instead of the SSE backend. Fatal — retrying
    // would loop forever against the same misroute.
    throw new FatalError(`SSE wrong content-type: ${contentType || '(none)'}`);
  }
  if (res.status === 401) {
    authRetryState.consecutiveAuthRetries += 1;
    if (authRetryState.consecutiveAuthRetries > MAX_CONSECUTIVE_AUTH_RETRIES) {
      // Refreshing has already been tried MAX_CONSECUTIVE_AUTH_RETRIES times
      // in a row without curing the 401 — the cause isn't a stale token.
      // Stop refreshing/reconnecting and surface fatal so the caller can show
      // a "stream lost" state instead of hammering the refresh endpoint.
      throw new FatalError(
        `SSE still 401 after ${MAX_CONSECUTIVE_AUTH_RETRIES} refresh+retry cycles — giving up`,
      );
    }
    let token: string;
    try {
      token = await refresh();
    } catch (err) {
      // As in client.ts and useTokenRefresh: only a 401 or 403 says that the session is
      // dead. Anything else is an outage, and says nothing about the token (web-006-02).
      const status = httpStatusOf(err);
      if (status === 401 || status === 403) throw new FatalError('SSE refresh failed');
      authRetryState.consecutiveAuthRetries -= 1;
      throw new RetriableError('SSE refresh not possible now');
    }
    headers.Authorization = `Bearer ${token}`;
    throw new RetriableError(
      `auth refreshed, retry (${authRetryState.consecutiveAuthRetries}/${MAX_CONSECUTIVE_AUTH_RETRIES})`,
    );
  }
  if (res.status === 429 || res.status === 408) {
    // Too many streams for now, says the gateway (web-006-03).
    throw new RetriableError(`SSE not now: ${res.status}`, (Number(res.headers?.get('retry-after')) || 0) * 1000);
  }
  if (res.status >= 400 && res.status < 500) {
    throw new FatalError(`SSE rejected: ${res.status}`);
  }
  // 5xx / other — transient; let the wrapper's onerror back off and reconnect.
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
   * long-lived stream (health, run events) set this to keep listening. A
   * function is asked at each close.
   */
  reconnectOnClose?: boolean | (() => boolean);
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

  // WEB-SEC-002 / WEB-QUAL-006: persists across every reconnect of THIS
  // stream (not module-level — a second concurrent stream gets its own
  // counters). authRetryState caps the 401-refresh cycle; consecutiveRetries
  // drives the real exponential backoff below, incremented on every retry
  // (401 or otherwise) and reset once a stream has stayed open for a while.
  const authRetryState: AuthRetryState = { consecutiveAuthRetries: 0 };
  let consecutiveRetries = 0;
  let openedAt: number | null = null;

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
      await handleAuthedOpen(res, headers, refresh, authRetryState);
      openedAt = performance.now();
      opts.onConnected?.();
    },
    onmessage: opts.onmessage,
    onerror(err) {
      if (err instanceof FatalError) throw err;
      if (openedAt !== null && performance.now() - openedAt >= STEADY_AFTER_MS) consecutiveRetries = 0;
      openedAt = null;
      consecutiveRetries += 1;
      const callerInterval = opts.onerror?.(err);
      // A caller-supplied interval always wins (mirrors the library's own
      // onerror contract); otherwise apply our real capped exponential
      // backoff instead of the library's flat 1000ms DefaultRetryInterval.
      const interval = typeof callerInterval === 'number' ? callerInterval : computeBackoffMs(consecutiveRetries);
      return Math.max(interval, err instanceof RetriableError ? err.retryAfterMs : 0);
    },
    onclose() {
      opts.onclose?.();
      const { reconnectOnClose } = opts;
      if (typeof reconnectOnClose === 'function' ? reconnectOnClose() : reconnectOnClose) {
        // Throwing routes back into the library's retry path (create()).
        throw new RetriableError('stream closed; reconnect');
      }
    },
  });
}
