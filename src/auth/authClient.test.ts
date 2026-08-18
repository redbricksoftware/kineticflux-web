import { describe, it, expect, vi } from 'vitest';

// RES-WEB-4a: authClient (the /auth/* axios instance — login/refresh/logout)
// previously had no request timeout either. Separate file from
// authStore.test.ts because the timeout is baked in at module-eval time, so
// the env-override case needs vi.resetModules() + a fresh dynamic import —
// mixing that with authStore.test.ts's already-imported useAuthStore singleton
// would risk cross-test store-identity bugs.
describe('authClient axios instance', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('has a default 20s request timeout', async () => {
    const { authClient } = await import('./authStore');
    expect(authClient.defaults.timeout).toBe(20_000);
  });

  it('honors VITE_API_TIMEOUT_MS when set', async () => {
    const original = import.meta.env.VITE_API_TIMEOUT_MS;
    (import.meta.env as Record<string, string | undefined>).VITE_API_TIMEOUT_MS = '5000';
    try {
      const { authClient } = await import('./authStore');
      expect(authClient.defaults.timeout).toBe(5000);
    } finally {
      (import.meta.env as Record<string, string | undefined>).VITE_API_TIMEOUT_MS = original;
    }
  });
});
