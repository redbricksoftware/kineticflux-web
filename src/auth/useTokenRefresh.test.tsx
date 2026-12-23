import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { makeAxiosError } from '@/test/makeAxiosError';
import { useAuthStore, type AuthStore } from './authStore';
import { useTokenRefresh } from './useTokenRefresh';

// Seed the real store with a typed partial of its state (zustand's setState
// accepts Partial<State>). Replaces the prior `as never` casts, which masked
// whether the seed actually matched the store shape.
function seedAuth(partial: Partial<AuthStore>): void {
  useAuthStore.setState(partial);
}

// Build a token whose payload carries a controllable `exp` (seconds).
function tokenWithExp(expSeconds: number): string {
  const enc = (o: unknown) =>
    btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const header = enc({ alg: 'HS256', typ: 'JWT' });
  const payload = enc({
    sub: 'u1',
    username: 'u1@acme.com',
    iat: Math.floor(Date.now() / 1000),
    exp: expSeconds,
    userPermissions: [],
  });
  return `${header}.${payload}.${enc('sig')}`;
}

// Typed to the store's own method signatures so the seed below is a real
// Partial<AuthStore>, not an `as never` escape hatch.
const refreshAccessToken = vi.fn<AuthStore['refreshAccessToken']>().mockResolvedValue('new-token');
const logout = vi.fn<AuthStore['logout']>().mockResolvedValue(undefined);
const applyBroadcastAccessToken = vi.fn<AuthStore['applyBroadcastAccessToken']>();
const setDbUnavailable = vi.fn<AuthStore['setDbUnavailable']>();

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  seedAuth({
    accessToken: tokenWithExp(Math.floor(Date.now() / 1000) + 600), // 10 min out
    refreshAccessToken,
    logout,
    applyBroadcastAccessToken,
    setDbUnavailable,
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useTokenRefresh', () => {
  it('schedules the refresh at exp - 60s plus a bounded random jitter', () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    // Math.random()=1 → maximum jitter (15s).
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(1);

    const exp = Math.floor(Date.now() / 1000) + 600;
    seedAuth({ accessToken: tokenWithExp(exp) });

    renderHook(() => useTokenRefresh());

    // base = (exp*1000 - now) - 60_000 ; jitter = random()*15_000.
    const base = exp * 1000 - Date.now() - 60_000;
    const scheduled = setTimeoutSpy.mock.calls
      .map((c) => c[1] as number)
      .find((d) => d >= base);
    expect(scheduled).toBeDefined();
    expect(scheduled!).toBe(base + 15_000);

    randSpy.mockRestore();
    setTimeoutSpy.mockRestore();
  });

  // A token whose exp is so near that base = exp*1000 - now - 60s <= 0, forcing
  // doRefresh() to fire synchronously on mount (no setTimeout).
  function nearExpiryToken(): string {
    return tokenWithExp(Math.floor(Date.now() / 1000) + 30); // 30s out < 60s buffer
  }

  // doRefresh runs a promise chain; flush its microtasks so the .then/.catch
  // settle. runAllTimersAsync also drains any retry timer we may have armed.
  async function flush(): Promise<void> {
    await vi.runAllTimersAsync();
  }

  it('does NOT log out when the proactive refresh fails with a 500 (transient outage → keep session)', async () => {
    refreshAccessToken.mockRejectedValueOnce(makeAxiosError(500));
    seedAuth({ accessToken: nearExpiryToken() });

    renderHook(() => useTokenRefresh());
    await flush();

    expect(refreshAccessToken).toHaveBeenCalled();
    expect(logout).not.toHaveBeenCalled();
    // Mirrors client.ts: a transient refresh failure flips dbUnavailable, not logout.
    expect(setDbUnavailable).toHaveBeenCalledWith(true);
  });

  it('does NOT log out on a network error (no response → keep session)', async () => {
    refreshAccessToken.mockRejectedValueOnce(makeAxiosError());
    seedAuth({ accessToken: nearExpiryToken() });

    renderHook(() => useTokenRefresh());
    await flush();

    expect(logout).not.toHaveBeenCalled();
    expect(setDbUnavailable).toHaveBeenCalledWith(true);
  });

  it('does NOT log out on a decode failure (REFRESH_DECODE_FAILED → keep session)', async () => {
    const decodeErr = new Error('decode boom');
    (decodeErr as Error & { code?: string }).code = 'REFRESH_DECODE_FAILED';
    refreshAccessToken.mockRejectedValueOnce(decodeErr);
    seedAuth({ accessToken: nearExpiryToken() });

    renderHook(() => useTokenRefresh());
    await flush();

    expect(logout).not.toHaveBeenCalled();
    expect(setDbUnavailable).toHaveBeenCalledWith(true);
  });

  it('logs out when the proactive refresh fails with a 401 (refresh cookie invalid)', async () => {
    refreshAccessToken.mockRejectedValueOnce(makeAxiosError(401));
    seedAuth({ accessToken: nearExpiryToken() });

    renderHook(() => useTokenRefresh());
    await flush();

    expect(logout).toHaveBeenCalled();
    expect(setDbUnavailable).not.toHaveBeenCalled();
  });

  it('logs out when the proactive refresh fails with a 403', async () => {
    refreshAccessToken.mockRejectedValueOnce(makeAxiosError(403));
    seedAuth({ accessToken: nearExpiryToken() });

    renderHook(() => useTokenRefresh());
    await flush();

    expect(logout).toHaveBeenCalled();
  });

  it('a follower tab adopts a broadcast token and does not run its own refresh', async () => {
    // BroadcastChannel delivery is a macrotask — use real timers for this case.
    vi.useRealTimers();
    // A long-lived token so the follower's own timer never fires during the test.
    seedAuth({
      accessToken: tokenWithExp(Math.floor(Date.now() / 1000) + 3600),
    });

    const bc = new BroadcastChannel('kf-auth');
    renderHook(() => useTokenRefresh());

    bc.postMessage({ type: 'kf-auth-refreshed', accessToken: 'leader-token' });

    await new Promise((r) => setTimeout(r, 20));
    expect(applyBroadcastAccessToken).toHaveBeenCalledWith('leader-token');
    expect(refreshAccessToken).not.toHaveBeenCalled();
    bc.close();
  });

  // The store sets the token before its promise settles, so the hook has run again by then.
  it('tells the other tabs the new token, and does not take that for an outage (web-009-01)', async () => {
    vi.useRealTimers();
    const next = tokenWithExp(Math.floor(Date.now() / 1000) + 3600);
    refreshAccessToken.mockImplementationOnce(async () => {
      useAuthStore.setState({ accessToken: next });
      await new Promise((r) => setTimeout(r, 20));
      return next;
    });
    seedAuth({ accessToken: tokenWithExp(Math.floor(Date.now() / 1000) + 5) });
    const heard = vi.fn();
    const otherTab = new BroadcastChannel('kf-auth');
    otherTab.onmessage = (e) => heard(e.data);

    renderHook(() => useTokenRefresh());

    await vi.waitFor(() => expect(heard).toHaveBeenCalledWith({ type: 'kf-auth-refreshed', accessToken: next }));
    expect(setDbUnavailable).not.toHaveBeenCalled();
    otherTab.close();
  });
});
