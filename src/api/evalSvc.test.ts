import { describe, it, expect, beforeEach, vi } from 'vitest';
import { buildEvalSvcConfig } from './evalSvc';
import { useAuthStore, type AuthStore } from '@/auth/authStore';

// Mirrors tokenSvc.test.ts — buildEvalSvcConfig follows the identical
// getFreshAccessToken-routed getHeaders() pattern (RES-WEB-4b).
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

describe('buildEvalSvcConfig', () => {
  beforeEach(() => {
    useAuthStore.getState().reset();
  });

  it('builds a header-mode config scoped to /admin/eval-svc', () => {
    const onError = () => {};
    const cfg = buildEvalSvcConfig({ onError });
    expect(cfg.baseURL).toBe('/admin/eval-svc');
    expect(cfg.auth.mode).toBe('header');
    expect(cfg.onError).toBe(onError);
  });

  it('honors VITE_API_BASE_URL as the baseURL prefix', () => {
    const original = import.meta.env.VITE_API_BASE_URL;
    (import.meta.env as Record<string, string | undefined>).VITE_API_BASE_URL = 'https://svc.example.com';
    try {
      const cfg = buildEvalSvcConfig({ onError: () => {} });
      expect(cfg.baseURL).toBe('https://svc.example.com/admin/eval-svc');
    } finally {
      (import.meta.env as Record<string, string | undefined>).VITE_API_BASE_URL = original;
    }
  });

  it('getHeaders returns Authorization header when access token is set', async () => {
    const fresh = tokenWithExp(Math.floor(Date.now() / 1000) + 600);
    useAuthStore.setState({ accessToken: fresh });
    const cfg = buildEvalSvcConfig({ onError: () => {} });
    if (cfg.auth.mode !== 'header') throw new Error('expected header mode');
    const headers = await cfg.auth.getHeaders();
    expect(headers).toEqual({ Authorization: `Bearer ${fresh}` });
  });

  it('getHeaders returns empty headers when no access token is set', async () => {
    const cfg = buildEvalSvcConfig({ onError: () => {} });
    if (cfg.auth.mode !== 'header') throw new Error('expected header mode');
    const headers = await cfg.auth.getHeaders();
    expect(headers).toEqual({});
  });

  // RES-WEB-4b: same self-heal contract as tokenSvc.test.ts — an expired
  // in-memory token must trigger a refresh before the request goes out.
  it('getHeaders refreshes an expired token and returns the fresh Bearer', async () => {
    const expired = tokenWithExp(Math.floor(Date.now() / 1000) - 3600);
    const refreshed = tokenWithExp(Math.floor(Date.now() / 1000) + 600);
    const refreshAccessToken = vi.fn<AuthStore['refreshAccessToken']>().mockResolvedValue(refreshed);
    useAuthStore.setState({ accessToken: expired, refreshAccessToken });

    const cfg = buildEvalSvcConfig({ onError: () => {} });
    if (cfg.auth.mode !== 'header') throw new Error('expected header mode');
    const headers = await cfg.auth.getHeaders();

    expect(refreshAccessToken).toHaveBeenCalledTimes(1);
    expect(headers).toEqual({ Authorization: `Bearer ${refreshed}` });
  });
});
