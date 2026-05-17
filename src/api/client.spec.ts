import { describe, it, expect, vi, beforeEach } from 'vitest';
import { client, setImpersonationActiveMirror } from './client';
import { setCachedElevationReason, clearCachedElevationReason } from '@/auth/impersonation/elevationCache';

vi.mock('@/auth/impersonation/elevationPrompt', () => ({
  promptElevationReason: vi.fn().mockResolvedValue('valid reason for the test'),
}));

vi.mock('@/auth/authStore', () => ({
  useAuthStore: { getState: () => ({ accessToken: null, refreshAccessToken: vi.fn(), logout: vi.fn() }) },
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

async function runRequestInterceptor(initial: any): Promise<any> {
  // Walk client.interceptors.request to find our registered handler chain.
  const handlers = (client.interceptors.request as any).handlers as Array<{ fulfilled: (cfg: any) => Promise<any> | any } | null>;
  let cfg = { headers: {}, ...initial };
  for (const h of handlers) {
    if (h) cfg = await h.fulfilled(cfg);
  }
  return cfg;
}
