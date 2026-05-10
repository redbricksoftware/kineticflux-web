import type { Page } from '@playwright/test';

// The super-admin's primary org — stable across the lifetime of the suite.
export const KNOWN_ORG_ID = '1c7ca961-89cc-4407-9945-a53d5cce15f4';
export const KNOWN_USER_ID = '6e969f66-b113-444d-a418-f55fe66179be';

/**
 * Exchange the stored kf_refresh cookie for a fresh access token.
 *
 * With test-fixture.ts the browser re-logs in before each test, so the
 * refresh cookie is always fresh when this is called. It is safe to call once
 * per test body.
 */
export async function getAccessToken(page: Page): Promise<string> {
  const res = await page.request.post('/auth/refresh_token');
  const body = await res.json() as { accessToken?: string };
  if (!body.accessToken) {
    throw new Error(`refresh_token failed: ${JSON.stringify(body)}`);
  }
  return body.accessToken;
}

/**
 * Decode the JWT payload to find the primary orgId.
 */
export function decodeOrgId(accessToken: string): string {
  const payload = accessToken.split('.')[1];
  const decoded = JSON.parse(Buffer.from(payload, 'base64').toString('utf8')) as {
    userPermissions?: Array<{ organizationId: string | null }>;
  };
  const entry = (decoded.userPermissions ?? []).find((p) => p.organizationId !== null);
  if (!entry?.organizationId) throw new Error('No org-scoped permission found in JWT');
  return entry.organizationId;
}

/**
 * Returns the known primary org ID for the test super-admin.
 * Accepts an optional `page` argument for call-site compatibility but ignores
 * it — the ID is hardcoded from the decoded JWT rather than re-fetching the
 * token each time (which would exhaust the single-use refresh token).
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function getOrgId(_page?: Page): Promise<string> {
  return KNOWN_ORG_ID;
}

/**
 * Module-level token cache. With the test-fixture login happening before each
 * test body, the refresh token is always valid for the first call; subsequent
 * calls within the same test reuse the already-obtained access token.
 *
 * Note: this cache is intentionally PER WORKER PROCESS because Playwright
 * workers do not share memory. Each worker will call getAccessToken once.
 */
let cachedToken: string | null = null;

export async function getCachedAccessToken(page: Page): Promise<string> {
  if (!cachedToken) {
    cachedToken = await getAccessToken(page);
  }
  return cachedToken;
}
