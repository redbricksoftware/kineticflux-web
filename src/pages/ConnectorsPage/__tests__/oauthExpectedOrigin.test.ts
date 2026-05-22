import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { getOauthExpectedOrigin } from '../oauthExpectedOrigin';

describe('getOauthExpectedOrigin', () => {
  let original: string | undefined;
  beforeEach(() => {
    original = import.meta.env.VITE_API_BASE_URL;
  });
  afterEach(() => {
    (import.meta.env as Record<string, string | undefined>).VITE_API_BASE_URL = original;
  });

  it('returns the origin derived from VITE_API_BASE_URL', () => {
    (import.meta.env as Record<string, string | undefined>).VITE_API_BASE_URL = 'https://api.kineticflux.io/some/path';
    expect(getOauthExpectedOrigin()).toBe('https://api.kineticflux.io');
  });

  it('falls back to window.location.origin when VITE_API_BASE_URL is empty', () => {
    (import.meta.env as Record<string, string | undefined>).VITE_API_BASE_URL = '';
    expect(getOauthExpectedOrigin()).toBe(window.location.origin);
  });

  it('falls back to window.location.origin when VITE_API_BASE_URL is malformed', () => {
    (import.meta.env as Record<string, string | undefined>).VITE_API_BASE_URL = 'not a url';
    expect(getOauthExpectedOrigin()).toBe(window.location.origin);
  });
});
