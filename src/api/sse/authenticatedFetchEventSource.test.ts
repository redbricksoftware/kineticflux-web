import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  handleAuthedOpen,
  authenticatedFetchEventSource,
  computeBackoffMs,
  RetriableError,
  FatalError,
  MAX_CONSECUTIVE_AUTH_RETRIES,
  BASE_RETRY_INTERVAL_MS,
  MAX_RETRY_INTERVAL_MS,
  type AuthRetryState,
} from './authenticatedFetchEventSource';

function eventStreamResponse(status: number): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => 'text/event-stream' },
  } as unknown as Response;
}

describe('handleAuthedOpen', () => {
  beforeEach(() => vi.clearAllMocks());

  it('on 401 onopen refreshes then mutates the SAME headers object before retry', async () => {
    const headers: Record<string, string> = { Authorization: 'Bearer OLD' };
    const refresh = vi.fn().mockResolvedValue('NEW');
    await expect(
      handleAuthedOpen({ status: 401, ok: false } as Response, headers, refresh),
    ).rejects.toBeInstanceOf(RetriableError);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(headers.Authorization).toBe('Bearer NEW'); // mutated in place
  });

  it('converts a refresh failure on 401 into a FatalError (no reconnect storm)', async () => {
    const headers: Record<string, string> = { Authorization: 'Bearer OLD' };
    const refresh = vi.fn().mockRejectedValue({ isAxiosError: true, response: { status: 401 } });
    await expect(
      handleAuthedOpen({ status: 401, ok: false } as Response, headers, refresh),
    ).rejects.toBeInstanceOf(FatalError);
    expect(headers.Authorization).toBe('Bearer OLD'); // untouched
  });

  it.each([undefined, 503])('goes on trying when the refresh is not possible now (%s), without counting it as a refused token (web-006-02)', async (status) => {
    const refresh = vi.fn().mockRejectedValue({ isAxiosError: true, response: status && { status } });
    const state: AuthRetryState = { consecutiveAuthRetries: 1 };
    await expect(handleAuthedOpen({ status: 401, ok: false } as Response, {}, refresh, state)).rejects.toBeInstanceOf(RetriableError);
    expect(state.consecutiveAuthRetries).toBe(1);
  });

  it('comes back after the time that the gateway asks for, when there are too many streams (web-006-03)', async () => {
    vi.useFakeTimers();
    try {
      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '5' } }))
        .mockResolvedValue(new Response(new ReadableStream(), { headers: { 'content-type': 'text/event-stream' } }));
      const controller = new AbortController();
      const onConnected = vi.fn();
      const stream = authenticatedFetchEventSource('http://x/events', { signal: controller.signal, onmessage: () => {}, onConnected, getAccessToken: () => 'T', fetchImpl });
      stream.catch(() => undefined);
      await vi.advanceTimersByTimeAsync(4_900);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(200);
      expect(onConnected).toHaveBeenCalled();
      controller.abort();
    } finally {
      vi.useRealTimers();
    }
  });

  it('on non-401 4xx throws FatalError (no reconnect storm)', async () => {
    await expect(
      handleAuthedOpen({ status: 403, ok: false } as Response, { Authorization: 'Bearer x' }, vi.fn()),
    ).rejects.toBeInstanceOf(FatalError);
  });

  it('on 5xx throws RetriableError (transient — let the library back off)', async () => {
    await expect(
      handleAuthedOpen({ status: 503, ok: false } as Response, {}, vi.fn()),
    ).rejects.toBeInstanceOf(RetriableError);
  });

  it('on 200 event-stream resolves and does not refresh', async () => {
    const refresh = vi.fn();
    await expect(handleAuthedOpen(eventStreamResponse(200), {}, refresh)).resolves.toBeUndefined();
    expect(refresh).not.toHaveBeenCalled();
  });
});

// WEB-SEC-002: a persistent 401 that ISN'T fixed by refreshing (e.g. a
// JWT_ACCESS_SECRET divergence between svc and sse-gateway) previously
// refreshed + retried forever — each cycle a real refresh() network call.
// handleAuthedOpen must give up after a bounded number of consecutive
// refresh-then-still-401 cycles.
describe('handleAuthedOpen — consecutive-401 cap (WEB-SEC-002)', () => {
  beforeEach(() => vi.clearAllMocks());

  it(`refreshes and retries for the first ${MAX_CONSECUTIVE_AUTH_RETRIES} consecutive 401s`, async () => {
    const headers: Record<string, string> = {};
    const refresh = vi.fn().mockResolvedValue('NEW');
    const state: AuthRetryState = { consecutiveAuthRetries: 0 };
    for (let i = 0; i < MAX_CONSECUTIVE_AUTH_RETRIES; i++) {
      await expect(
        handleAuthedOpen({ status: 401, ok: false } as Response, headers, refresh, state),
      ).rejects.toBeInstanceOf(RetriableError);
    }
    expect(refresh).toHaveBeenCalledTimes(MAX_CONSECUTIVE_AUTH_RETRIES);
  });

  it(`gives up with FatalError (no further refresh) on the 401 after ${MAX_CONSECUTIVE_AUTH_RETRIES} refresh+retry cycles`, async () => {
    const headers: Record<string, string> = {};
    const refresh = vi.fn().mockResolvedValue('NEW');
    const state: AuthRetryState = { consecutiveAuthRetries: 0 };
    for (let i = 0; i < MAX_CONSECUTIVE_AUTH_RETRIES; i++) {
      await expect(
        handleAuthedOpen({ status: 401, ok: false } as Response, headers, refresh, state),
      ).rejects.toBeInstanceOf(RetriableError);
    }
    refresh.mockClear();
    // The (MAX+1)th consecutive 401 gives up instead of looping forever.
    await expect(
      handleAuthedOpen({ status: 401, ok: false } as Response, headers, refresh, state),
    ).rejects.toBeInstanceOf(FatalError);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('a genuine successful open resets the consecutive-401 counter', async () => {
    const headers: Record<string, string> = {};
    const refresh = vi.fn().mockResolvedValue('NEW');
    const state: AuthRetryState = { consecutiveAuthRetries: 0 };
    for (let i = 0; i < MAX_CONSECUTIVE_AUTH_RETRIES; i++) {
      await handleAuthedOpen({ status: 401, ok: false } as Response, headers, refresh, state).catch(() => {});
    }
    // A real successful connect in between resets the counter...
    await handleAuthedOpen(eventStreamResponse(200), headers, refresh, state);
    expect(state.consecutiveAuthRetries).toBe(0);
    // ...so the stream can absorb another full run of retries afterward
    // instead of immediately hitting the cap from stale count.
    refresh.mockClear();
    for (let i = 0; i < MAX_CONSECUTIVE_AUTH_RETRIES; i++) {
      await expect(
        handleAuthedOpen({ status: 401, ok: false } as Response, headers, refresh, state),
      ).rejects.toBeInstanceOf(RetriableError);
    }
    expect(refresh).toHaveBeenCalledTimes(MAX_CONSECUTIVE_AUTH_RETRIES);
  });

  it('without an authRetryState arg (back-compat), never accumulates across separate calls', async () => {
    // Existing callers/tests that omit the 4th arg must keep working — each
    // call gets an implicit fresh counter, so this is NOT how the cap engages
    // in practice (authenticatedFetchEventSource always supplies a persistent
    // state object across reconnects).
    const refresh = vi.fn().mockResolvedValue('NEW');
    for (let i = 0; i < MAX_CONSECUTIVE_AUTH_RETRIES + 2; i++) {
      await expect(
        handleAuthedOpen({ status: 401, ok: false } as Response, {}, refresh),
      ).rejects.toBeInstanceOf(RetriableError);
    }
  });
});

describe('computeBackoffMs (WEB-QUAL-006: real capped exponential backoff)', () => {
  it('doubles per attempt starting from the base interval', () => {
    expect(computeBackoffMs(1)).toBe(BASE_RETRY_INTERVAL_MS);
    expect(computeBackoffMs(2)).toBe(BASE_RETRY_INTERVAL_MS * 2);
    expect(computeBackoffMs(3)).toBe(BASE_RETRY_INTERVAL_MS * 4);
    expect(computeBackoffMs(4)).toBe(BASE_RETRY_INTERVAL_MS * 8);
  });

  it('caps at MAX_RETRY_INTERVAL_MS regardless of how high the attempt count climbs', () => {
    expect(computeBackoffMs(20)).toBe(MAX_RETRY_INTERVAL_MS);
    expect(computeBackoffMs(1000)).toBe(MAX_RETRY_INTERVAL_MS);
  });

  it('treats attempt <= 1 as the base interval (no negative/zero exponent surprises)', () => {
    expect(computeBackoffMs(0)).toBe(BASE_RETRY_INTERVAL_MS);
    expect(computeBackoffMs(-5)).toBe(BASE_RETRY_INTERVAL_MS);
  });
});

// End-to-end: the wrapper actually wires the cap + backoff into the library's
// retry-interval hook (onerror's return value), and stops reconnecting rather
// than looping forever. Deterministic via fake timers — no real-timing waits.
describe('authenticatedFetchEventSource — persistent 401 gives up instead of looping forever', () => {
  it('stops after MAX_CONSECUTIVE_AUTH_RETRIES cycles with growing backoff between attempts', async () => {
    vi.useFakeTimers();
    try {
      let callCount = 0;
      const fetchImpl = vi.fn(async () => {
        callCount += 1;
        return new Response(null, { status: 401 });
      }) as unknown as typeof fetch;

      const controller = new AbortController();
      const streamPromise = authenticatedFetchEventSource('http://x/events', {
        signal: controller.signal,
        onmessage: () => {},
        getAccessToken: () => 'stale',
        refresh: async () => 'still-stale',
        fetchImpl,
      });
      // Swallow the eventual rejection here; asserted below via `.rejects`.
      streamPromise.catch(() => {});

      // Let the initial connect settle.
      await vi.advanceTimersByTimeAsync(0);
      expect(callCount).toBe(1);

      // Drain every retry cycle. Each cycle's wait grows (real exponential
      // backoff, not the library's flat 1000ms) — advancing by the capped
      // max is always enough to flush the next cycle regardless of the
      // exact interval, keeping this assertion robust to the growth curve.
      for (let i = 0; i < MAX_CONSECUTIVE_AUTH_RETRIES; i++) {
        await vi.advanceTimersByTimeAsync(MAX_RETRY_INTERVAL_MS);
      }

      // No more reconnect attempts after the cap — the stream gave up.
      expect(callCount).toBe(MAX_CONSECUTIVE_AUTH_RETRIES + 1);
      await expect(streamPromise).rejects.toBeInstanceOf(FatalError);

      // Advancing further must NOT produce another fetch — proves the loop
      // actually stopped rather than merely being mid-backoff.
      await vi.advanceTimersByTimeAsync(MAX_RETRY_INTERVAL_MS * 2);
      expect(callCount).toBe(MAX_CONSECUTIVE_AUTH_RETRIES + 1);

      controller.abort();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('authenticatedFetchEventSource live-token injection', () => {
  it('injects the access token via a custom fetch read at request time', async () => {
    // The library snapshots headers once; we defeat that by reading the token
    // through a custom fetch on each request. Verify the wrapper's authedFetch
    // applies the live token the store reports at connect time.
    const token = 'OLD';
    const seenAuth: Array<string | null> = [];
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const h = new Headers(init?.headers);
      seenAuth.push(h.get('Authorization'));
      return new Response(new ReadableStream(), {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      });
    }) as unknown as typeof fetch;

    const controller = new AbortController();
    void authenticatedFetchEventSource('http://x/events', {
      signal: controller.signal,
      onmessage: () => {},
      getAccessToken: () => token,
      refresh: async () => 'NEW',
      fetchImpl,
    });
    await new Promise((r) => setTimeout(r, 5));
    expect(seenAuth[0]).toBe('Bearer OLD');
    controller.abort();
  });

  // WEB-TEST-002: the test above only ever drives ONE connect, so mutating
  // `token` after the fact was observationally dead — it would have passed
  // identically if authedFetch captured the token once at construction
  // instead of reading it live. Actually drive a reconnect (a 401 -> refresh
  // -> the library's own RetriableError backoff -> retry) and assert the
  // SECOND connect carries the freshly-refreshed token, not a replay of the
  // stale one.
  it('re-reads the live access token on reconnect after a 401 (not a captured value)', async () => {
    vi.useFakeTimers();
    try {
      let token = 'OLD';
      const seenAuth: Array<string | null> = [];
      let callCount = 0;
      const fetchImpl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        callCount += 1;
        const h = new Headers(init?.headers);
        seenAuth.push(h.get('Authorization'));
        if (callCount === 1) {
          // First connect: the token is stale — respond 401 so handleAuthedOpen
          // refreshes and throws RetriableError, driving the library's own
          // reconnect (fetch-event-source's default 1000ms backoff).
          return new Response(null, { status: 401 });
        }
        return new Response(new ReadableStream(), {
          status: 200,
          headers: { 'content-type': 'text/event-stream' },
        });
      }) as unknown as typeof fetch;

      const controller = new AbortController();
      void authenticatedFetchEventSource('http://x/events', {
        signal: controller.signal,
        onmessage: () => {},
        getAccessToken: () => token,
        refresh: async () => {
          token = 'NEW';
          return token;
        },
        fetchImpl,
      });

      // Let the first connect + 401 + refresh settle (no real timer needed yet).
      await vi.advanceTimersByTimeAsync(0);
      expect(seenAuth[0]).toBe('Bearer OLD');
      expect(callCount).toBe(1);

      // Advance past fetch-event-source's default RetriableError backoff (1000ms).
      await vi.advanceTimersByTimeAsync(1000);

      expect(callCount).toBe(2);
      expect(seenAuth[1]).toBe('Bearer NEW');

      controller.abort();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('reconnectOnClose', () => {
  it('is asked at each clean close, and the live token goes with the next request (sse-gateway-003-04)', async () => {
    vi.useFakeTimers();
    try {
      const seen: (string | null)[] = [];
      const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit) => {
        seen.push(new Headers(init?.headers).get('Authorization'));
        return new Response('data: {}\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } });
      }) as typeof fetch;
      const goesOn = vi.fn(() => seen.length < 2);
      const stream = authenticatedFetchEventSource('http://x/events', {
        signal: new AbortController().signal,
        onmessage: () => {},
        getAccessToken: () => `T${seen.length}`,
        reconnectOnClose: goesOn,
        fetchImpl,
      });
      await vi.advanceTimersByTimeAsync(5_000);
      await stream;
      expect(seen).toEqual(['Bearer T0', 'Bearer T1']);
      expect(goesOn).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('waits longer each time while the stream closes at once, and starts again after one that stayed open (sse-gateway-003-04, sse-gateway-004-05)', async () => {
    vi.useFakeTimers();
    try {
      let staysOpenMs = 0;
      let opens = 0;
      const fetchImpl = (async () => {
        opens += 1;
        const body = new ReadableStream({
          start: (controller) => void setTimeout(() => controller.close(), staysOpenMs),
        });
        return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
      }) as typeof fetch;
      const ctrl = new AbortController();
      void authenticatedFetchEventSource('http://x/events', {
        signal: ctrl.signal,
        onmessage: () => {},
        getAccessToken: () => 'T',
        reconnectOnClose: true,
        fetchImpl,
      });
      // After 0, 1, 3, 7, 15, 31, 61 and 91 seconds.
      await vi.advanceTimersByTimeAsync(120_000);
      expect(opens).toBe(8);

      staysOpenMs = 20_000;
      await vi.advanceTimersByTimeAsync(2_000);
      expect(opens).toBe(9);
      // It closes after 20 seconds, and the next one comes a second later.
      await vi.advanceTimersByTimeAsync(21_500);
      expect(opens).toBe(10);
      ctrl.abort();
    } finally {
      vi.useRealTimers();
    }
  });
});
