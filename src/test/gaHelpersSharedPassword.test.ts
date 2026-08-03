import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// WEB-SEC-027 regression guard.
//
// The module under test — e2e/live/helpers/ga-helpers.ts — lives under e2e/,
// which vitest.config.ts excludes from test-file discovery (`exclude:
// ['e2e/**', ...]`). That exclude only governs which files vitest treats as
// *test files*; it does not block importing an e2e/ module from a test file
// that lives outside e2e/. So this file stays under src/test/ (vitest-visible)
// and reaches into e2e/live/helpers/ga-helpers.ts via a relative dynamic
// import, per the brief's option (b).
//
// What this guards: ga-helpers.ts used to fall back to a committed literal
// password ('REMOVED-QA-PASSWORD') whenever KF_TEST_PASSWORD was unset AND the run
// wasn't CI — so any local/non-CI run silently used a hardcoded password that
// seed/rbac-accounts.sql copies onto 7 seeded accounts, including a
// PLATFORM_ADMIN and org OWNERs. The fix removed the fallback entirely and
// made the guard throw at module-IMPORT time in every environment. These
// tests import the real module (not a mock) so a regression that
// reintroduces the fallback, or narrows the throw back to a CI-only branch,
// fails here.
const GA_HELPERS_PATH = '../../e2e/live/helpers/ga-helpers';

describe('ga-helpers SHARED_TEST_PASSWORD (WEB-SEC-027)', () => {
  const originalValue = process.env.KF_TEST_PASSWORD;

  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    if (originalValue === undefined) {
      delete process.env.KF_TEST_PASSWORD;
    } else {
      process.env.KF_TEST_PASSWORD = originalValue;
    }
    vi.resetModules();
  });

  it('throws on import when KF_TEST_PASSWORD is unset — no literal fallback reachable', async () => {
    delete process.env.KF_TEST_PASSWORD;
    await expect(import(GA_HELPERS_PATH)).rejects.toThrow(/KF_TEST_PASSWORD/);
  });

  it('throws on import when KF_TEST_PASSWORD is an empty string', async () => {
    process.env.KF_TEST_PASSWORD = '';
    await expect(import(GA_HELPERS_PATH)).rejects.toThrow(/KF_TEST_PASSWORD/);
  });

  // Whitespace-only hardening: a non-empty whitespace string is truthy in
  // JS, so a bare `!kfTestPassword` check would treat KF_TEST_PASSWORD='   '
  // as "configured" and let it through to a real login attempt, failing
  // later with an opaque error instead of this clear message.
  it('throws on import when KF_TEST_PASSWORD is whitespace-only', async () => {
    process.env.KF_TEST_PASSWORD = '   ';
    await expect(import(GA_HELPERS_PATH)).rejects.toThrow(/KF_TEST_PASSWORD/);
  });

  it('never throws the retired committed literal — the thrown error carries no password value', async () => {
    delete process.env.KF_TEST_PASSWORD;
    await expect(import(GA_HELPERS_PATH)).rejects.not.toThrow(/REMOVED-QA-PASSWORD/);
  });

  it('exposes the env value as SHARED_TEST_PASSWORD when KF_TEST_PASSWORD is set', async () => {
    process.env.KF_TEST_PASSWORD = 'a-test-only-password-value';
    const mod = await import(GA_HELPERS_PATH);
    expect(mod.SHARED_TEST_PASSWORD).toBe('a-test-only-password-value');
  });

  it('never falls back to the retired literal password when KF_TEST_PASSWORD is set to something else', async () => {
    process.env.KF_TEST_PASSWORD = 'a-test-only-password-value';
    const mod = await import(GA_HELPERS_PATH);
    expect(mod.SHARED_TEST_PASSWORD).not.toBe('REMOVED-QA-PASSWORD');
  });
});
