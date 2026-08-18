import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useAuthStore, type AuthStore } from './authStore';
import { getFreshAccessToken } from './getFreshAccessToken';

// Build a token whose payload carries a controllable `exp` (seconds).
// Mirrors useTokenRefresh.test.tsx's tokenWithExp helper.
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

function seedAuth(partial: Partial<AuthStore>): void {
  useAuthStore.setState(partial);
}

describe('getFreshAccessToken', () => {
  beforeEach(() => {
    useAuthStore.getState().reset();
  });

  it('returns the current token without refreshing when it is not expired', async () => {
    const refreshAccessToken = vi.fn<AuthStore['refreshAccessToken']>();
    const fresh = tokenWithExp(Math.floor(Date.now() / 1000) + 600);
    seedAuth({ accessToken: fresh, refreshAccessToken });

    const token = await getFreshAccessToken();

    expect(token).toBe(fresh);
    expect(refreshAccessToken).not.toHaveBeenCalled();
  });

  it('awaits a refresh and returns the new token when the current one is expired', async () => {
    const expired = tokenWithExp(Math.floor(Date.now() / 1000) - 3600);
    const refreshed = tokenWithExp(Math.floor(Date.now() / 1000) + 600);
    const refreshAccessToken = vi.fn<AuthStore['refreshAccessToken']>().mockResolvedValue(refreshed);
    seedAuth({ accessToken: expired, refreshAccessToken });

    const token = await getFreshAccessToken();

    expect(refreshAccessToken).toHaveBeenCalledTimes(1);
    expect(token).toBe(refreshed);
  });

  it('awaits a refresh when no token is present at all', async () => {
    const refreshed = tokenWithExp(Math.floor(Date.now() / 1000) + 600);
    const refreshAccessToken = vi.fn<AuthStore['refreshAccessToken']>().mockResolvedValue(refreshed);
    seedAuth({ accessToken: null, refreshAccessToken });

    const token = await getFreshAccessToken();

    expect(refreshAccessToken).toHaveBeenCalledTimes(1);
    expect(token).toBe(refreshed);
  });

  it('does not throw when the refresh fails — returns whatever is left in memory', async () => {
    const expired = tokenWithExp(Math.floor(Date.now() / 1000) - 3600);
    const refreshAccessToken = vi.fn<AuthStore['refreshAccessToken']>().mockRejectedValue(new Error('refresh failed'));
    seedAuth({ accessToken: expired, refreshAccessToken });

    const result = await getFreshAccessToken();

    expect(refreshAccessToken).toHaveBeenCalledTimes(1);
    expect(result).toBe(expired);
  });

  it('treats a malformed token the same as expired — refreshes instead of returning it', async () => {
    const refreshed = tokenWithExp(Math.floor(Date.now() / 1000) + 600);
    const refreshAccessToken = vi.fn<AuthStore['refreshAccessToken']>().mockResolvedValue(refreshed);
    seedAuth({ accessToken: 'not-a-jwt', refreshAccessToken });

    const token = await getFreshAccessToken();

    expect(refreshAccessToken).toHaveBeenCalledTimes(1);
    expect(token).toBe(refreshed);
  });
});
