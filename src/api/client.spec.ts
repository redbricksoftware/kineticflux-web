import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { AxiosError } from 'axios';
import { client, setImpersonationActiveMirror } from './client';
import { setCachedElevationReason, clearCachedElevationReason } from '@/auth/impersonation/elevationCache';

vi.mock('@/auth/impersonation/elevationPrompt', () => ({
  promptElevationReason: vi.fn().mockResolvedValue('valid reason for the test'),
}));

// authStore mock is mutable per-test — different tests need different
// refreshAccessToken behavior to exercise the 401-vs-5xx branching in the
// response interceptor.
const authStoreState: {
  accessToken: string | null;
  refreshAccessToken: ReturnType<typeof vi.fn>;
  logout: ReturnType<typeof vi.fn>;
  setDbUnavailable: ReturnType<typeof vi.fn>;
} = {
  accessToken: null,
  refreshAccessToken: vi.fn(),
  logout: vi.fn(),
  setDbUnavailable: vi.fn(),
};

vi.mock('@/auth/authStore', () => ({
  useAuthStore: { getState: () => authStoreState },
}));

describe('client elevation interceptor', () => {
  beforeEach(() => { clearCachedElevationReason(); setImpersonationActiveMirror(false); });

  it('does NOT add elevation headers on GET', async () => {
    setImpersonationActiveMirror(true);
    const cfg = await runRequestInterceptor({ method: 'get', url: '/x' });
    expect(cfg.headers?.['X-Impersonation-Elevate']).toBeUndefined();
  });

  it('adds headers on POST from cache when present', async () => {
    setImpersonationActiveMirror(true);
    setCachedElevationReason('cached reason text', 30_000);
    const cfg = await runRequestInterceptor({ method: 'post', url: '/x' });
    expect(cfg.headers?.['X-Impersonation-Elevate']).toBe('1');
    expect(cfg.headers?.['X-Impersonation-Reason']).toBe('cached reason text');
  });

  it('does NOT touch /platform/impersonate/* requests', async () => {
    setImpersonationActiveMirror(true);
    setCachedElevationReason('cached', 30_000);
    const cfg = await runRequestInterceptor({ method: 'post', url: '/platform/impersonate/end' });
    expect(cfg.headers?.['X-Impersonation-Elevate']).toBeUndefined();
  });

  it('does NOT touch /auth/* requests', async () => {
    setImpersonationActiveMirror(true);
    setCachedElevationReason('cached', 30_000);
    const cfg = await runRequestInterceptor({ method: 'post', url: '/auth/refresh_token' });
    expect(cfg.headers?.['X-Impersonation-Elevate']).toBeUndefined();
  });

  it('does NOT touch non-mutating requests when not impersonating', async () => {
    setImpersonationActiveMirror(false);
    const cfg = await runRequestInterceptor({ method: 'post', url: '/anywhere' });
    expect(cfg.headers?.['X-Impersonation-Elevate']).toBeUndefined();
  });
});

describe('client response interceptor — refresh failure handling', () => {
  beforeEach(() => {
    authStoreState.refreshAccessToken = vi.fn();
    authStoreState.logout = vi.fn();
    authStoreState.setDbUnavailable = vi.fn();
    // Restore window.location.href tracking
    if (typeof window !== 'undefined') {
      Object.defineProperty(window, 'location', {
        writable: true,
        value: { pathname: '/platform/health', search: '', href: '' },
      });
    }
  });

  async function runResponseHandler(err: Partial<AxiosError>): Promise<unknown> {
    // Locate the response interceptor's rejection handler (the only one
    // registered) and invoke it directly with a fabricated AxiosError.
    const handlers = (client.interceptors.response as unknown as {
      handlers: Array<{ rejected: (e: unknown) => unknown } | null>;
    }).handlers;
    const handler = handlers.find((h) => h && typeof h.rejected === 'function');
    if (!handler) throw new Error('no response interceptor registered');
    return handler.rejected(err);
  }

  it('treats refresh failing with 503 as DB-unavailable: no logout, no redirect, sets flag', async () => {
    const refreshErr = Object.assign(new Error('boom'), { response: { status: 503 } });
    authStoreState.refreshAccessToken = vi.fn().mockRejectedValue(refreshErr);

    await expect(
      runResponseHandler({
        config: { url: '/runs', _retry: false } as unknown as AxiosError['config'],
        response: { status: 401 } as unknown as AxiosError['response'],
      }),
    ).rejects.toBeDefined();

    expect(authStoreState.setDbUnavailable).toHaveBeenCalledWith(true);
    expect(authStoreState.logout).not.toHaveBeenCalled();
    expect(window.location.href).toBe('');
  });

  it('treats refresh failing with network error (no response) as DB-unavailable', async () => {
    authStoreState.refreshAccessToken = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));

    await expect(
      runResponseHandler({
        config: { url: '/runs', _retry: false } as unknown as AxiosError['config'],
        response: { status: 401 } as unknown as AxiosError['response'],
      }),
    ).rejects.toBeDefined();

    expect(authStoreState.setDbUnavailable).toHaveBeenCalledWith(true);
    expect(authStoreState.logout).not.toHaveBeenCalled();
  });

  it('treats refresh failing with 401 as auth-invalid: logout + redirect', async () => {
    const refreshErr = Object.assign(new Error('bad token'), { response: { status: 401 } });
    authStoreState.refreshAccessToken = vi.fn().mockRejectedValue(refreshErr);

    await expect(
      runResponseHandler({
        config: { url: '/runs', _retry: false } as unknown as AxiosError['config'],
        response: { status: 401 } as unknown as AxiosError['response'],
      }),
    ).rejects.toBeDefined();

    expect(authStoreState.logout).toHaveBeenCalled();
    expect(window.location.href).toMatch(/^\/login\?redirect=/);
    expect(authStoreState.setDbUnavailable).not.toHaveBeenCalled();
  });
});

async function runRequestInterceptor(initial: any): Promise<any> {
  // Walk client.interceptors.request to find our registered handler chain.
  const handlers = (client.interceptors.request as any).handlers as Array<{ fulfilled: (cfg: any) => Promise<any> | any } | null>;
  let cfg = { headers: {}, ...initial };
  for (const h of handlers) {
    if (h) cfg = await h.fulfilled(cfg);
  }
  return cfg;
}
