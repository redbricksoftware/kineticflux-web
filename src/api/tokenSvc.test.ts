import { describe, it, expect, beforeEach, vi } from 'vitest';
import { buildTokenSvcConfig } from './tokenSvc';
import { useAuthStore, type AuthStore } from '@/auth/authStore';

// Build a token whose payload carries a controllable `exp` (seconds).
// Mirrors useTokenRefresh.test.tsx / getFreshAccessToken.test.ts.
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

describe('buildTokenSvcConfig', () => {
  beforeEach(() => {
    useAuthStore.getState().reset();
  });

  it('builds a header-mode config with empty default baseUrl', () => {
    const onError = () => {};
    const cfg = buildTokenSvcConfig({ onError });
    expect(cfg.baseUrl).toBe('');
    expect(cfg.auth.mode).toBe('header');
    expect(cfg.onError).toBe(onError);
  });

  it('honors VITE_API_BASE_URL when set', () => {
    const original = import.meta.env.VITE_API_BASE_URL;
    (import.meta.env as Record<string, string | undefined>).VITE_API_BASE_URL = 'https://svc.example.com';
    try {
      const cfg = buildTokenSvcConfig({ onError: () => {} });
      expect(cfg.baseUrl).toBe('https://svc.example.com');
    } finally {
      (import.meta.env as Record<string, string | undefined>).VITE_API_BASE_URL = original;
    }
  });

  it('getHeaders returns Authorization header when access token is set', async () => {
    useAuthStore.setState({ accessToken: 'tok-123' });
    const cfg = buildTokenSvcConfig({ onError: () => {} });
    if (cfg.auth.mode !== 'header') throw new Error('expected header mode');
    const headers = await cfg.auth.getHeaders();
    expect(headers).toEqual({ Authorization: 'Bearer tok-123' });
  });

  it('getHeaders returns empty headers when no access token is set', async () => {
    const cfg = buildTokenSvcConfig({ onError: () => {} });
    if (cfg.auth.mode !== 'header') throw new Error('expected header mode');
    const headers = await cfg.auth.getHeaders();
    expect(headers).toEqual({});
  });

  // RES-WEB-4b: token-svc-ui's getHeaders() is awaited by http.ts before every
  // request. When the token expired mid-session (e.g. during a proactive-
  // refresh outage window — see resilience audit §4), getHeaders() must
  // self-heal by refreshing BEFORE returning, so a panel query succeeds
  // instead of 401ing with no recovery path.
  it('getHeaders refreshes an expired token and returns the fresh Bearer', async () => {
    const expired = tokenWithExp(Math.floor(Date.now() / 1000) - 3600);
    const refreshed = tokenWithExp(Math.floor(Date.now() / 1000) + 600);
    const refreshAccessToken = vi.fn<AuthStore['refreshAccessToken']>().mockResolvedValue(refreshed);
    useAuthStore.setState({ accessToken: expired, refreshAccessToken });

    const cfg = buildTokenSvcConfig({ onError: () => {} });
    if (cfg.auth.mode !== 'header') throw new Error('expected header mode');
    const headers = await cfg.auth.getHeaders();

    expect(refreshAccessToken).toHaveBeenCalledTimes(1);
    expect(headers).toEqual({ Authorization: `Bearer ${refreshed}` });
  });
});
