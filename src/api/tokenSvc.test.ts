import { describe, it, expect, beforeEach } from 'vitest';
import { buildTokenSvcConfig } from './tokenSvc';
import { useAuthStore } from '@/auth/authStore';

describe('buildTokenSvcConfig', () => {
  beforeEach(() => {
    useAuthStore.setState({ accessToken: null });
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
});
