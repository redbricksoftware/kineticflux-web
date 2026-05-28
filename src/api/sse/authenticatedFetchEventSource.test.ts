import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handleAuthedOpen, RetriableError, FatalError } from './authenticatedFetchEventSource';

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
