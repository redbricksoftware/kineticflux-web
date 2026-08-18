import { describe, it, expect, vi } from 'vitest';

// RES-WEB-4a: the axios instance previously had NO request timeout (axios
// default is 0 = none), so a hung TCP connection left the UI spinning
// indefinitely — indistinguishable from "still working" (resilience audit
// §1/§5). `timeout` is read once at module-eval time, so exercising the env
// override requires a fresh module registry (mirrors the resetModules
// pattern in src/i18n/__tests__/documentLang.test.ts).
describe('client axios instance', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('has a default 20s request timeout', async () => {
    const { client } = await import('./client');
    expect(client.defaults.timeout).toBe(20_000);
  });

  it('honors VITE_API_TIMEOUT_MS when set', async () => {
    const original = import.meta.env.VITE_API_TIMEOUT_MS;
    (import.meta.env as Record<string, string | undefined>).VITE_API_TIMEOUT_MS = '5000';
    try {
      const { client } = await import('./client');
      expect(client.defaults.timeout).toBe(5000);
    } finally {
      (import.meta.env as Record<string, string | undefined>).VITE_API_TIMEOUT_MS = original;
    }
  });
});
