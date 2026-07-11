import { describe, it, expect, beforeEach } from 'vitest';
import { useThemeStore } from '@/stores/themeStore';
import { useAuthStore } from '@/auth/authStore';

// ---------------------------------------------------------------------------
// localStorage hygiene (W28c)
//
// Per CLAUDE.md the web app uses localStorage for NON-SENSITIVE UI preferences
// only. Access tokens live in heap, refresh tokens in an HttpOnly cookie, and
// user PII / org identifiers are fetched per-page. This test exercises the real
// localStorage writers (theme persist + locale) and the auth store, then scans
// the entire localStorage for anything that looks like a credential, an email,
// or an org/user identifier — so a future change that quietly persists secret
// material fails loudly here.
// ---------------------------------------------------------------------------

// Keys the app is allowed to persist. Any other key is a regression to triage.
const ALLOWED_KEYS = new Set(['kf_locale', 'kf-theme']);

// A signed JWT begins with a base64url-encoded `{"alg":...}` header — in
// practice "eyJ". The mock access token uses the same shape.
const JWT_HEADER_PREFIX = /eyJ/;
const BEARER = /bearer/i;
const EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
// UUID v4-ish — org/user ids are UUIDs and must never be persisted.
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

function snapshotLocalStorage(): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)!;
    out[key] = localStorage.getItem(key) ?? '';
  }
  return out;
}

describe('localStorage hygiene', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('persists only allowlisted UI-preference keys after exercising the writers', () => {
    // Drive the real writers.
    useThemeStore.getState().setPref('dark');
    localStorage.setItem('kf_locale', 'fr'); // mirrors LanguageSwitcher

    // Put a token into the in-memory auth store; it must NOT reach localStorage.
    useAuthStore.setState({ accessToken: 'eyJhbGciOiJIUZI1Ni.SECRET.sig' });

    const store = snapshotLocalStorage();
    for (const key of Object.keys(store)) {
      expect(ALLOWED_KEYS.has(key)).toBe(true);
    }
  });

  it('never writes a token, bearer string, email, or UUID into any localStorage value', () => {
    useThemeStore.getState().setPref('light');
    localStorage.setItem('kf_locale', 'es');
    useAuthStore.setState({
      accessToken: 'eyJhbGciOiJIUZI1Ni.SECRET.sig',
      user: {
        userId: '33333333-3333-3333-3333-333333333333',
        emailOrUserName: 'bryce@acme.com',
        name: 'Bryce',
        preferredLanguage: 'en',
        preferredTheme: 'system',
        mustChangePassword: false,
      },
    });

    const store = snapshotLocalStorage();
    for (const [key, value] of Object.entries(store)) {
      const blob = `${key}=${value}`;
      expect(blob, `localStorage[${key}] leaks a JWT`).not.toMatch(JWT_HEADER_PREFIX);
      expect(blob, `localStorage[${key}] leaks a bearer`).not.toMatch(BEARER);
      expect(blob, `localStorage[${key}] leaks an email`).not.toMatch(EMAIL);
      expect(blob, `localStorage[${key}] leaks a UUID`).not.toMatch(UUID);
    }
  });
});
