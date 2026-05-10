import { describe, it, expect } from 'vitest';
import { buildTokenSvcConfig } from './tokenSvc';

describe('buildTokenSvcConfig', () => {
  it('builds a cookie-mode config pointed at the svc proxy', () => {
    const onError = () => {};
    const cfg = buildTokenSvcConfig({ onError });
    expect(cfg.baseUrl).toBe('/api');
    expect(cfg.auth).toEqual({ mode: 'cookie' });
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
});
