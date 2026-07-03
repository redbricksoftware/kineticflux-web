import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  handleAuthedOpen,
  authenticatedFetchEventSource,
  RetriableError,
  FatalError,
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
    const refresh = vi.fn().mockRejectedValue(new Error('refresh boom'));
    await expect(
      handleAuthedOpen({ status: 401, ok: false } as Response, headers, refresh),
    ).rejects.toBeInstanceOf(FatalError);
    expect(headers.Authorization).toBe('Bearer OLD'); // untouched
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
