import type { Page } from '@playwright/test';
import { decodeOrgId, getAccessToken, resolveOrgId } from './ga-helpers';

// ---------------------------------------------------------------------------
// auth.ts — token + org helpers for the live e2e suite.
//
// The old hardcoded KNOWN_ORG_ID / KNOWN_USER_ID constants are GONE: they were
// deleted on the 2026-06-05 DB reset and silently 404/403'd every org-scoped
// spec (FINDINGS ST-INFRA-1). Org id is now resolved at RUNTIME via
// ga-helpers.resolveOrgId (JWT decode + super-admin lookup fallback), cached per
// worker so we don't burn a refresh token on every call.
// ---------------------------------------------------------------------------

export { getAccessToken, decodeOrgId };

/** Per-worker org-id cache (Playwright workers don't share memory). */
let cachedOrgId: string | null = null;

/**
 * The active org id for the logged-in account. Resolved once per worker.
 * Works for both org-scoped accounts (decoded from the JWT) and the
 * platform/super-admin default account (falls back to the Acme seed org).
 */
export async function getOrgId(page: Page): Promise<string> {
  if (!cachedOrgId) {
    cachedOrgId = await resolveOrgId(page);
  }
  return cachedOrgId;
}

/**
 * Per-worker access-token cache (avoids exhausting the single-use refresh token).
 *
 * web-01-F3 DESIGN CONSTRAINT: this cache is keyed only on the worker lifetime —
 * it assumes ALL tests within a given worker share the same login session and
 * account identity (i.e. the default super-admin fixture account).
 *
 * DO NOT use getCachedAccessToken in tests that call loginAs() to switch
 * roles or that need a fresh, role-specific token. Use getAccessToken() per
 * test body instead (each test's page object is a fresh context and its own
 * refresh-token state is independent).
 *
 * Limitation: if a test runs past the access-token TTL (~15 min) and a later
 * test in the same worker calls this, it will receive the expired (but not
 * yet invalid) token. Mitigation: the live suite is short enough that TTL
 * expiry is not a practical issue.
 */
let cachedToken: string | null = null;

export async function getCachedAccessToken(page: Page): Promise<string> {
  if (!cachedToken) {
    cachedToken = await getAccessToken(page);
  }
  return cachedToken;
}

/**
 * Reset the per-worker token cache. Call in beforeEach/afterEach when a test
 * switches accounts via loginAs() and subsequent tests may re-enter this file's
 * helpers with a different session.
 */
export function resetCachedToken(): void {
  cachedToken = null;
}
