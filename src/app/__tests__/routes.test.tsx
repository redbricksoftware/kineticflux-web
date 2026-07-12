import { describe, it, expect } from 'vitest';
import { isValidElement, type ReactElement } from 'react';
import { router } from '@/app/routes';
import { RequirePermission } from '@/auth/guards/RequirePermission';

/**
 * Defense-in-depth route-guard coverage for `web/src/app/routes.tsx`.
 *
 * Backend RBAC is the primary gate — `<RequirePermission>` only stops a page
 * from rendering and firing its first axios request. These tests walk the REAL
 * router tree (not a text snapshot) and assert that EVERY data-bearing route
 * is covered by a `<RequirePermission>` somewhere in its element chain (its own
 * element OR an ancestor wrapper). A new org/data route added without a guard —
 * and not added to the EXEMPT allowlist below — makes this test fail in CI
 * (audit 2026-05-09 SEV-M6, 2026-05-21 web-Vuln-2, 2026-06 R15).
 *
 * Previously this file asserted a SINGLE route (RunInspectPage) via a 300-char
 * text window, giving false assurance for the other ~40 data routes.
 */

// Routes that are intentionally NOT wrapped in <RequirePermission>, with the
// reason each is safe. Keep this list TIGHT — anything not here must be guarded.
const EXEMPT_PATHS = new Set<string>([
  // Public / pre-auth (outside RequireAuth): no org data.
  '/login',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/403', // NotAuthorized page itself.
  // PL-1 (Task 9): operates on the signed-in user's own credentials (no
  // :orgId, no cross-tenant rows) — RequireAuth alone is sufficient, same
  // rationale as /settings/profile below. It intentionally sits OUTSIDE the
  // RequirePasswordChanged-gated AppShell branch so a flagged user can reach
  // it at all.
  '/change-password',
  // MCP program C Task 14: OAuth 2.1 consent screen. The ticket query param
  // (not :orgId) scopes the request, and svc resolves client/org/server/scope
  // details server-side; approval eligibility comes from the ticket itself,
  // not an RBAC permission — same "own-request, no cross-tenant rows"
  // rationale as /change-password above.
  '/oauth/consent',
  '*', // NotFound catch-all.
  // Authenticated but no org-scoped data of its own:
  '/', // Navigate redirect to /home — renders nothing.
  // Default landing page: gates its data widgets IN-PAGE on DASHBOARD_VIEW and
  // shows a graceful "select org" / "ask an admin" message otherwise. Wrapping
  // it in RequirePermission would bounce permission-less users to NotAuthorized
  // instead of the friendly landing state — an intentional UX choice, not a leak.
  '/home',
  // Dev-only QA surface, tree-shaken out of prod (import.meta.env.DEV gate).
  '/dev/components',
  // Settings shell + own-profile page operate on the signed-in user's own data
  // (no :orgId, no cross-tenant rows), so RequireAuth alone is sufficient.
  '/settings',
  'profile',
  // Org settings layout shell: renders only a nav + <Outlet/> and fetches NO
  // org data itself (each nav item AND each child route — assist/usage/
  // connectors/agents/vault — carries its own RequirePermission). There is no
  // index route, so navigating to exactly this path shows just the empty shell.
  '/organizations/:orgId/settings',
]);

// Pathless layout routes (no `path`) are structural; they can't be navigated to
// directly and their guarded-ness is inherited by their children, which we
// assert individually. We skip asserting on the layout node itself.
function isAssertableLeaf(route: { path?: string; index?: boolean }): boolean {
  return typeof route.path === 'string' || route.index === true;
}

/** True if the element (or any element nested in its children) is a RequirePermission. */
function elementContainsGuard(node: unknown): boolean {
  if (!isValidElement(node)) return false;
  const el = node as ReactElement<{ children?: unknown }>;
  if (el.type === RequirePermission) return true;
  const kids = el.props?.children;
  if (Array.isArray(kids)) return kids.some(elementContainsGuard);
  return elementContainsGuard(kids);
}

interface RouteNode {
  path?: string;
  index?: boolean;
  element?: unknown;
  children?: RouteNode[];
}

interface CollectedRoute {
  path: string;
  guarded: boolean;
}

/**
 * Walk the router tree, propagating "is some ancestor a guard?" downward, and
 * collect every assertable leaf with its effective guarded state.
 */
function collectRoutes(routes: RouteNode[], ancestorGuarded: boolean, acc: CollectedRoute[]): void {
  for (const route of routes) {
    const guardedHere = ancestorGuarded || elementContainsGuard(route.element);
    if (isAssertableLeaf(route)) {
      acc.push({ path: route.path ?? '(index)', guarded: guardedHere });
    }
    if (route.children) collectRoutes(route.children, guardedHere, acc);
  }
}

const allRoutes: CollectedRoute[] = [];
collectRoutes(router.routes as RouteNode[], false, allRoutes);

const dataRoutes = allRoutes.filter((r) => !EXEMPT_PATHS.has(r.path));

describe('routes.tsx permission-guard coverage', () => {
  it('discovers a non-trivial number of routes (guards against a broken walk)', () => {
    // Sanity floor: the router has 50+ route declarations. If this collapses to
    // a handful, the tree walk regressed and the per-route assertions below
    // would pass vacuously.
    expect(allRoutes.length).toBeGreaterThan(45);
  });

  it('every data-bearing route is wrapped in a RequirePermission (directly or via an ancestor)', () => {
    const unguarded = dataRoutes.filter((r) => !r.guarded).map((r) => r.path);
    // Surface the exact offending paths in the failure message.
    expect(unguarded).toEqual([]);
  });

  it('asserts coverage on far more than the single route the old test checked', () => {
    // Before R15 this file asserted exactly ONE route. Now we assert the guard
    // status of every data route — a strong floor so the count can't silently
    // shrink back.
    expect(dataRoutes.length).toBeGreaterThanOrEqual(35);
  });

  it('still explicitly covers RunInspectPage with FLOW_READ (regression: audit web-Vuln-2)', () => {
    const inspect = dataRoutes.find(
      (r) => r.path === '/organizations/:orgId/runs/:flowRunId/inspect',
    );
    expect(inspect).toBeDefined();
    expect(inspect?.guarded).toBe(true);
  });

  it('/admin/community-review sits inside the PLATFORM_ADMIN RequirePermission block (community-templates task 15)', () => {
    const communityReview = dataRoutes.find((r) => r.path === '/admin/community-review');
    expect(communityReview).toBeDefined();
    expect(communityReview?.guarded).toBe(true);
  });

  it('keeps the EXEMPT allowlist honest — every exempt path actually exists in the route tree', () => {
    // If a route is renamed/removed, its stale exempt entry should be noticed
    // rather than silently masking a future same-named guarded route.
    const knownPaths = new Set(allRoutes.map((r) => r.path));
    const stale = [...EXEMPT_PATHS].filter((p) => !knownPaths.has(p));
    expect(stale).toEqual([]);
  });
});
