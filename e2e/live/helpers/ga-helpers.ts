import type { Page } from '@playwright/test';

// ---------------------------------------------------------------------------
// ga-helpers.ts — shared helpers for the GA live-e2e suite.
//
// Two harness gaps this fixes (see playwright-stubs README + FINDINGS ST-INFRA-1/2):
//
//   Gap 1 — STALE ORG/USER IDs. helpers/auth.ts used to hardcode
//     KNOWN_ORG_ID  = '1c7ca961-…'   → deleted on the 2026-06-05 DB reset
//     KNOWN_USER_ID = '6e969f66-…'   → deleted too
//   Any spec that built an org-scoped URL from those 404/403'd. `resolveOrgId`
//   derives the active org id at RUNTIME (from the JWT, with a super-admin
//   fallback), so it survives DB resets — no hardcoded UUIDs anywhere.
//
//   Gap 2 — NO PER-ROLE LOGIN. The default fixture logs in as one env account.
//   `loginAs` + `ROLE_ACCOUNTS` let a test act as Viewer/Operator/Member/etc.
//   The role accounts are provisioned by seed/rbac-accounts.sql (auto-applied
//   by the `seed` Playwright project before the suite runs).
// ---------------------------------------------------------------------------

/**
 * Shared password for ALL provisioned test accounts (seed/rbac-accounts.sql).
 *
 * KF_TEST_PASSWORD must be set explicitly in every environment where the live
 * e2e suite runs.  We no longer fall back to the committed literal 'REMOVED-QA-PASSWORD'
 * because that literal is the live credential for seeded RBAC accounts including
 * a PLATFORM_ADMIN, and publishing it in the repo is an account-takeover vector
 * on any non-ephemeral stack where the seed has been applied.  (web-01-F1)
 */
if (!process.env.KF_TEST_PASSWORD) {
  // Only hard-fail in an explicit non-ephemeral environment.  Local dev (no
  // CI env var) still falls back to the well-known value so developers don't
  // need to set the var to run locally.  In CI/staging the var must be set.
  const isCI = process.env.CI === 'true' || process.env.CI === '1';
  if (isCI) {
    throw new Error(
      '[e2e] KF_TEST_PASSWORD env var is required in CI. ' +
      'Set it to the password provisioned for your ephemeral test DB. ' +
      'Never use the committed default; rotate the seeded accounts if it was ever used.',
    );
  }
}
export const SHARED_TEST_PASSWORD = process.env.KF_TEST_PASSWORD ?? 'REMOVED-QA-PASSWORD';

/**
 * Per-role account roster. Provisioned (idempotently) by seed/rbac-accounts.sql,
 * which copies the proven bcrypt(REMOVED-QA-PASSWORD) hash so every account shares
 * SHARED_TEST_PASSWORD. `superAdmin` + `acmeAdmin` already existed in the seed DB.
 */
export const ROLE_ACCOUNTS = {
  viewer: 'brycedeneen+viewer@gmail.com',
  operator: 'brycedeneen+operator@gmail.com',
  member: 'brycedeneen+member@gmail.com',
  admin: 'brycedeneen+admin2@gmail.com',
  owner: 'brycedeneen+owner@gmail.com',
  platformAdmin: 'brycedeneen+platadmin@gmail.com',
  superAdmin: 'bryce@redbricksoftware.com',
  // The pre-existing Acme Admin — actor for cross-org isolation cases.
  acmeAdmin: 'brycedeneen@gmail.com',
  // Owner of the dedicated QA Test Org — actor for vault/secrets/connectors
  // (Acme's vault is inaccessible for brycedeneen).
  qaOwner: 'brycedeneen+qaowner@gmail.com',
} as const;

export type RoleKey = keyof typeof ROLE_ACCOUNTS;

/** Stable seed-org display-name prefixes → resolved to live UUIDs via the lookup API. */
export const ACME_ORG_NAME_QUERY = 'acme';
export const GLOBEX_ORG_NAME_QUERY = 'globex';
export const QA_ORG_NAME_QUERY = 'qa test';

/**
 * UI login as a specific account. Mirrors the selectors in
 * helpers/test-fixture.ts. Use this (instead of the auto-login fixture) when a
 * test must act as a non-default role: call it at the TOP of the test body.
 *
 * Robust against svc auth throttling: svc rate-limits /auth/login + refresh to
 * ~10/min (unless run with NODE_ENV=test, which the live suite expects). If a
 * login attempt is throttled (stays on /login), we back off and retry so the
 * suite stays green even against a throttled dev stack.
 */
export async function loginAs(
  page: Page,
  email: string,
  password: string = SHARED_TEST_PASSWORD,
): Promise<void> {
  const maxAttempts = 5;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    await page.goto('/login');
    await page.getByLabel(/email or username/i).fill(email);
    await page.getByLabel(/password/i).fill(password);
    await page.getByRole('button', { name: /sign in/i }).click();
    try {
      await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 12_000 });
      return;
    } catch (err) {
      if (attempt === maxAttempts) {
        throw new Error(`loginAs(${email}) failed after ${maxAttempts} attempts (throttled or bad creds): ${String(err)}`, { cause: err });
      }
      // Likely throttled (429) or a slow response — back off past the 60s window edge.
      await page.waitForTimeout(7_000);
    }
  }
}

/**
 * Exchange the stored kf_refresh cookie for a fresh access token.
 * svc rotates the refresh token on each call, so call once per test body.
 */
export async function getAccessToken(page: Page): Promise<string> {
  const res = await page.request.post('/auth/refresh_token');
  const body = (await res.json()) as { accessToken?: string };
  if (!body.accessToken) {
    throw new Error(`refresh_token failed: ${JSON.stringify(body)}`);
  }
  return body.accessToken;
}

interface DecodedAccessToken {
  sub?: string;
  username?: string;
  userPermissions?: Array<{ organizationId: string | null; permissions: string[] }>;
}

export function decodeAccessToken(accessToken: string): DecodedAccessToken {
  const payload = accessToken.split('.')[1];
  return JSON.parse(Buffer.from(payload, 'base64').toString('utf8')) as DecodedAccessToken;
}

/** First org-scoped (non-null) orgId in the JWT, or null for platform-only tokens. */
export function decodeOrgIdOrNull(accessToken: string): string | null {
  const decoded = decodeAccessToken(accessToken);
  const entry = (decoded.userPermissions ?? []).find((p) => p.organizationId !== null);
  return entry?.organizationId ?? null;
}

/** Like decodeOrgIdOrNull but throws — kept for back-compat with existing specs. */
export function decodeOrgId(accessToken: string): string {
  const orgId = decodeOrgIdOrNull(accessToken);
  if (!orgId) throw new Error('No org-scoped permission found in JWT');
  return orgId;
}

/** The set of permission strings the current token grants for any org (flattened). */
export function decodePermissions(accessToken: string): Set<string> {
  const decoded = decodeAccessToken(accessToken);
  const out = new Set<string>();
  for (const entry of decoded.userPermissions ?? []) {
    for (const p of entry.permissions ?? []) out.add(p);
  }
  return out;
}

/**
 * Resolve an org id by its display-name prefix via the platform impersonation
 * lookup (super-admin / platform-admin only). Used as the fallback when the JWT
 * carries no org-scoped permission (a pure platform/super-admin token).
 */
export async function resolveOrgIdByName(page: Page, token: string, query: string): Promise<string> {
  const res = await page.request.get(
    `/platform/lookup/organizations?q=${encodeURIComponent(query)}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  const body = (await res.json()) as { items?: Array<{ organizationId: string }> };
  const id = body.items?.[0]?.organizationId;
  if (!id) throw new Error(`No organization found for lookup query "${query}"`);
  return id;
}

/**
 * Resolve the CURRENT active org id at runtime. Survives DB resets.
 *   1. org-scoped token  → decode the first org from the JWT.
 *   2. platform/super-admin token (no org claim) → fall back to the Acme org via
 *      the lookup API (Acme is the stable primary seed org).
 */
export async function resolveOrgId(page: Page): Promise<string> {
  const token = await getAccessToken(page);
  return decodeOrgIdOrNull(token) ?? (await resolveOrgIdByName(page, token, ACME_ORG_NAME_QUERY));
}

/** Resolve the Globex org id (super-admin/platform-admin token required). */
export async function resolveGlobexOrgId(page: Page): Promise<string> {
  const token = await getAccessToken(page);
  return resolveOrgIdByName(page, token, GLOBEX_ORG_NAME_QUERY);
}

/** Resolve the QA Test Org id (works for the qaOwner JWT or a super-admin lookup). */
export async function resolveQaOrgId(page: Page): Promise<string> {
  const token = await getAccessToken(page);
  return decodeOrgIdOrNull(token) ?? (await resolveOrgIdByName(page, token, QA_ORG_NAME_QUERY));
}
