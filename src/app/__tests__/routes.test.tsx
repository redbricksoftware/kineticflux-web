import { describe, it, expect } from 'vitest';
import { isValidElement, type ReactElement } from 'react';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { matchRoutes } from 'react-router';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/renderWithProviders';
import { router } from '@/app/routes';
import { RequirePermission } from '@/auth/guards/RequirePermission';

/**
 * Defense-in-depth route-guard coverage for `web/src/app/routes.tsx`.
 *
 * Backend RBAC is the primary gate — `<RequirePermission>` only stops a page
 * from rendering and firing its first axios request. These tests walk the REAL
 * router tree (not a text snapshot) and assert two things about every
 * data-bearing route: that it is covered by a `<RequirePermission>` somewhere in
 * its element chain (its own element OR an ancestor wrapper), and WHICH
 * permissions that chain demands. A new org/data route added without a guard —
 * and not added to the EXEMPT allowlist below — makes this test fail in CI, and
 * so does silently weakening an existing guard (audit 2026-05-09 SEV-M6,
 * 2026-05-21 web-Vuln-2, 2026-06 R15).
 *
 * Previously this file asserted a SINGLE route (RunInspectPage) via a 300-char
 * text window, giving false assurance for the other ~40 data routes. It then
 * asserted guard PRESENCE only, so downgrading PLATFORM_ADMIN to FLOW_READ on
 * the whole /admin tree would have stayed green — hence EXPECTED_PERMISSIONS.
 *
 * Paths below are FULL joined paths (parent + '/' + child), not the relative
 * segments the route elements declare, so an exemption or an expectation can
 * never leak onto a same-named route elsewhere in the tree.
 */

// Routes that are intentionally NOT wrapped in <RequirePermission>, with the
// reason each is safe. Keep this list TIGHT — anything not here must be guarded.
const EXEMPT_PATHS = new Set<string>([
  // Public / pre-auth (outside RequireAuth): no org data.
  '/login',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/reset', // the same page, at the path svc puts in its emails
  '/invite', // public invitation preview/acceptance page; token is in the URL fragment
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
  // Settings shell, own-profile and own-connected-apps pages operate on the signed-in user's own data
  // (no :orgId, no cross-tenant rows), so RequireAuth alone is sufficient.
  '/settings',
  '/settings/profile',
  '/settings/connected-apps',
  // Org settings layout shell: renders only a nav + <Outlet/> and fetches NO
  // org data itself (each nav item AND each child route — assist/usage/
  // connectors/agents/vault — carries its own RequirePermission). There is no
  // index route, so navigating to exactly this path shows just the empty shell.
  '/organizations/:orgId/settings',
]);

/**
 * The permission each guarded route actually demands, keyed by full path.
 *
 * This map is TOTAL over the guarded data routes: a guarded route missing from
 * it fails the test, so a new route cannot be added without declaring what gates
 * it. Values are the permissions collected across the whole ancestor chain, so a
 * route inside the shared PLATFORM_ADMIN <Outlet> group lists PLATFORM_ADMIN
 * even though its own element carries no guard.
 */
const EXPECTED_PERMISSIONS: Record<string, PermissionENUM[]> = {
  // Org-scoped app surface.
  '/assist': [PermissionENUM.FLOW_READ],
  '/assist/:conversationId': [PermissionENUM.FLOW_READ],
  '/flows': [PermissionENUM.FLOW_READ],
  '/flows/:id': [PermissionENUM.FLOW_READ],
  '/logs': [PermissionENUM.FLOW_READ],
  '/organizations/:orgId/runs/:flowRunId/inspect': [PermissionENUM.FLOW_READ],
  '/quotes': [PermissionENUM.PRO_SERVICE_QUOTE_VIEW],
  '/quotes/:id': [PermissionENUM.PRO_SERVICE_QUOTE_VIEW],
  '/secrets': [PermissionENUM.SECRET_MANAGE],
  '/organizations/:orgId/admin/dependency-graph': [PermissionENUM.ORG_DEPENDENCY_GRAPH_READ],

  // Org settings tree — each child carries its own gate; the layout does not.
  '/organizations/:orgId/settings/assist': [PermissionENUM.ASSIST_ORG_CONFIGURE],
  '/organizations/:orgId/settings/my-assist': [PermissionENUM.FLOW_EDIT],
  '/organizations/:orgId/settings/usage': [PermissionENUM.ORGANIZATION_READ],
  '/organizations/:orgId/settings/usage/raw': [PermissionENUM.ORGANIZATION_READ],
  '/organizations/:orgId/settings/flux-rate-card': [PermissionENUM.ORGANIZATION_READ],
  '/organizations/:orgId/settings/connectors': [PermissionENUM.CONNECTOR_MANAGE],
  '/organizations/:orgId/settings/agents': [PermissionENUM.AGENT_READ],
  '/organizations/:orgId/settings/mcp-servers': [PermissionENUM.MCP_SERVER_READ],
  '/organizations/:orgId/settings/mcp-servers/:id': [PermissionENUM.MCP_SERVER_READ],
  '/organizations/:orgId/settings/connected-apps': [PermissionENUM.MEMBERSHIP_MANAGE],
  '/organizations/:orgId/settings/members': [PermissionENUM.MEMBERSHIP_MANAGE],
  '/organizations/:orgId/settings/vault': [
    PermissionENUM.MANAGE_ORG_VAULT,
    PermissionENUM.VIEW_ORG_VAULT_STATUS,
  ],
  '/organizations/:orgId/settings/tier-policy': [PermissionENUM.PROVIDER_ALLOWLIST_MANAGE],
  '/organizations/:orgId/settings/billing': [PermissionENUM.BILLING_MANAGE],

  // Flux Credit pricing: deliberately NOT the blanket PLATFORM_ADMIN the rest
  // of /admin/* uses (credit-core spec §8) — authoring is CONFIGURE, the recon
  // dashboard is VIEW-only.
  '/admin/flux-pricing': [PermissionENUM.FLUX_PRICING_CONFIGURE],
  '/admin/flux-reconciliation': [PermissionENUM.FLUX_PRICING_VIEW],

  // Connector OAuth app credential store: same "delegable capability, not the
  // blanket /admin/* gate" rationale as the Flux pricing routes above.
  '/admin/connector-apps': [PermissionENUM.CONNECTOR_APP_CONFIGURE],

  // Cross-org admin tree — every route inherits the shared PLATFORM_ADMIN gate.
  '/admin/users': [PermissionENUM.PLATFORM_ADMIN],
  '/admin/users/:userId': [PermissionENUM.PLATFORM_ADMIN],
  '/admin/organizations': [PermissionENUM.PLATFORM_ADMIN],
  '/admin/organizations/:orgId': [PermissionENUM.PLATFORM_ADMIN],
  '/admin/component-ai-metadata': [PermissionENUM.PLATFORM_ADMIN],
  '/admin/templates': [PermissionENUM.PLATFORM_ADMIN],
  '/admin/templates/:templateId/edit': [PermissionENUM.PLATFORM_ADMIN],
  '/admin/community-review': [PermissionENUM.PLATFORM_ADMIN],
  '/admin/community-review/:templateId': [PermissionENUM.PLATFORM_ADMIN],
  '/admin/assist-config': [PermissionENUM.PLATFORM_ADMIN],
  '/admin/token-svc/*': [PermissionENUM.PLATFORM_ADMIN],
  '/admin/eval/*': [PermissionENUM.PLATFORM_ADMIN],
  '/admin/quotes': [PermissionENUM.PLATFORM_ADMIN],
  '/admin/quotes/:id': [PermissionENUM.PLATFORM_ADMIN],
  '/admin/settings/pro-service-quotes': [PermissionENUM.PLATFORM_ADMIN],
  '/admin/consent-notices': [PermissionENUM.PLATFORM_ADMIN],

  // Cross-org platform tree — same shared gate, via PlatformLayout.
  '/platform': [PermissionENUM.PLATFORM_ADMIN],
  '/platform/flows': [PermissionENUM.PLATFORM_ADMIN],
  '/platform/drift': [PermissionENUM.PLATFORM_ADMIN],
  '/platform/flow-interface-health': [PermissionENUM.PLATFORM_ADMIN],
  '/platform/runs/failed': [PermissionENUM.PLATFORM_ADMIN],
  '/platform/runs/:flowRunId': [PermissionENUM.PLATFORM_ADMIN],
  '/platform/audit': [PermissionENUM.PLATFORM_ADMIN],
  '/platform/health': [PermissionENUM.PLATFORM_ADMIN],
  '/platform/queue-health': [PermissionENUM.PLATFORM_ADMIN],
  '/platform/webhook-deliverability': [PermissionENUM.PLATFORM_ADMIN],
  '/platform/connector-vendor-health': [PermissionENUM.PLATFORM_ADMIN],
  '/platform/cost-usage': [PermissionENUM.PLATFORM_ADMIN],
  '/platform/logs': [PermissionENUM.PLATFORM_ADMIN],
  '/platform/logs/tail': [PermissionENUM.PLATFORM_ADMIN],
  '/platform/impersonate/history': [PermissionENUM.PLATFORM_ADMIN],
  '/platform/impersonate/sessions/:id': [PermissionENUM.PLATFORM_ADMIN],
  '/platform/deleted-flows': [PermissionENUM.PLATFORM_ADMIN],
  '/platform/unbillable-usage': [PermissionENUM.PLATFORM_ADMIN],
  // Mounted outside PlatformLayout (full-viewport canvas), so it carries its own.
  '/platform/flows/:orgId/:flowId': [PermissionENUM.PLATFORM_ADMIN],
};

// Pathless layout routes (no `path`) are structural; they can't be navigated to
// directly and their guarded-ness is inherited by their children, which we
// assert individually. We skip asserting on the layout node itself.
function isAssertableLeaf(route: { path?: string; index?: boolean }): boolean {
  return typeof route.path === 'string' || route.index === true;
}

interface GuardScan {
  guarded: boolean;
  permissions: string[];
}

/**
 * Find every RequirePermission in an element subtree and record the permissions
 * it demands. Recurses through wrappers (Suspense, fragments) rather than
 * matching source text, and keeps descending past a match so nested guards are
 * all accounted for.
 */
function scanElementGuards(node: unknown, acc: GuardScan): GuardScan {
  if (!isValidElement(node)) return acc;
  const el = node as ReactElement<{ children?: unknown; permissions?: unknown }>;
  if (el.type === RequirePermission) {
    acc.guarded = true;
    const permissions = el.props?.permissions;
    if (Array.isArray(permissions)) acc.permissions.push(...(permissions as string[]));
  }
  const kids = el.props?.children;
  if (Array.isArray(kids)) kids.forEach((kid) => scanElementGuards(kid, acc));
  else scanElementGuards(kids, acc);
  return acc;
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
  permissions: string[];
}

interface WalkContext {
  path: string;
  guarded: boolean;
  permissions: readonly string[];
}

const ROOT_CONTEXT: WalkContext = { path: '', guarded: false, permissions: [] };

/**
 * The route's full path: children declare RELATIVE segments, so they must be
 * joined onto the parent before anything compares them against an allowlist —
 * otherwise a bare segment like 'profile' matches wherever it appears.
 */
function joinPath(parentPath: string, route: RouteNode): string {
  if (typeof route.path !== 'string') {
    // Pathless layout / index route: contributes no segment of its own.
    return route.index === true ? `${parentPath}/(index)` : parentPath;
  }
  if (route.path.startsWith('/')) return route.path;
  if (parentPath === '') return route.path;
  return `${parentPath.replace(/\/+$/, '')}/${route.path}`;
}

function sortedUnique(values: readonly string[]): string[] {
  return [...new Set(values)].sort();
}

/**
 * Walk the router tree, propagating the full path and the accumulated guard
 * chain downward, and collect every assertable leaf with its effective state.
 */
function collectRoutes(routes: RouteNode[], parent: WalkContext, acc: CollectedRoute[]): void {
  for (const route of routes) {
    const scan = scanElementGuards(route.element, { guarded: false, permissions: [] });
    const context: WalkContext = {
      path: joinPath(parent.path, route),
      guarded: parent.guarded || scan.guarded,
      permissions: [...parent.permissions, ...scan.permissions],
    };
    if (isAssertableLeaf(route)) {
      acc.push({
        path: context.path,
        guarded: context.guarded,
        permissions: sortedUnique(context.permissions),
      });
    }
    if (route.children) collectRoutes(route.children, context, acc);
  }
}

const allRoutes: CollectedRoute[] = [];
collectRoutes(router.routes as RouteNode[], ROOT_CONTEXT, allRoutes);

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
    expect(inspect?.permissions).toEqual([PermissionENUM.FLOW_READ]);
  });

  it('/admin/community-review sits inside the PLATFORM_ADMIN RequirePermission block (community-templates task 15)', () => {
    const communityReview = dataRoutes.find((r) => r.path === '/admin/community-review');
    expect(communityReview).toBeDefined();
    expect(communityReview?.guarded).toBe(true);
    expect(communityReview?.permissions).toEqual([PermissionENUM.PLATFORM_ADMIN]);
  });

  it('keeps the EXEMPT allowlist honest — every exempt path actually exists in the route tree', () => {
    // If a route is renamed/removed, its stale exempt entry should be noticed
    // rather than silently masking a future same-named guarded route.
    const knownPaths = new Set(allRoutes.map((r) => r.path));
    const stale = [...EXEMPT_PATHS].filter((p) => !knownPaths.has(p));
    expect(stale).toEqual([]);
  });
});

describe('routes.tsx guards demand the RIGHT permission', () => {
  it('serves the link in the emails of svc: /reset?token=<userId>.<code>', async () => {
    const match = matchRoutes(router.routes, '/reset?token=u.c')?.at(-1);
    renderWithProviders(<>{(match?.route as { element?: ReactElement }).element}</>, { initialEntries: ['/reset?token=u.c'] });
    expect(await screen.findByRole('heading', { name: 'Set a new password' }, { timeout: 20_000 })).toBeInTheDocument();
  });

  it('declares an expected permission for every guarded data route', () => {
    // A guarded route absent from EXPECTED_PERMISSIONS is a route whose gate
    // nobody has written down — the map is total by design.
    const undeclared = dataRoutes
      .filter((r) => r.guarded && !(r.path in EXPECTED_PERMISSIONS))
      .map((r) => r.path);
    expect(undeclared).toEqual([]);
  });

  it('keeps the expectation map honest — every declared path actually exists', () => {
    const knownPaths = new Set(dataRoutes.map((r) => r.path));
    const stale = Object.keys(EXPECTED_PERMISSIONS).filter((p) => !knownPaths.has(p));
    expect(stale).toEqual([]);
  });

  it('gates each route on exactly the declared permissions (a downgrade fails here)', () => {
    // Compare as one object so a failure names every drifted path at once
    // instead of stopping at the first.
    const actual: Record<string, string[]> = {};
    const expected: Record<string, string[]> = {};
    for (const [path, permissions] of Object.entries(EXPECTED_PERMISSIONS)) {
      const route = dataRoutes.find((r) => r.path === path);
      actual[path] = route?.permissions ?? ['(route not found)'];
      expected[path] = sortedUnique(permissions);
    }
    expect(actual).toEqual(expected);
  });

  it('pins the two cross-org trees on PLATFORM_ADMIN specifically', () => {
    // The blast radius the audits care about most: /admin and /platform read and
    // mutate ACROSS organizations, so nothing weaker may gate them.
    // Documented exceptions — routes deliberately gated on a NARROWER,
    // delegable capability instead of the blanket PLATFORM_ADMIN. Note
    // RequirePermission is OR over the list, so these must NOT also list
    // PLATFORM_ADMIN: that would re-widen the gate to every platform admin,
    // which is the opposite of what a dedicated permission is for.
    const NARROWER_GATE_EXCEPTIONS = [
      '/admin/flux-', // Flux Credit pricing + reconciliation (credit-core spec §8).
      '/admin/connector-apps', // Connector OAuth app credential store (CONNECTOR_APP_CONFIGURE).
    ];
    const crossOrg = dataRoutes.filter(
      (r) =>
        (r.path.startsWith('/admin/') || r.path.startsWith('/platform')) &&
        !NARROWER_GATE_EXCEPTIONS.some((prefix) => r.path.startsWith(prefix)),
    );
    expect(crossOrg.length).toBeGreaterThanOrEqual(30);
    const notPlatformAdmin = crossOrg
      .filter((r) => !r.permissions.includes(PermissionENUM.PLATFORM_ADMIN))
      .map((r) => r.path);
    expect(notPlatformAdmin).toEqual([]);
  });
});

describe('route-path collection', () => {
  it('joins child segments onto the parent path', () => {
    const collected: CollectedRoute[] = [];
    collectRoutes(
      [
        {
          path: '/organizations/:orgId/settings',
          children: [{ path: 'mcp-servers', children: [{ path: ':id' }] }],
        },
      ],
      ROOT_CONTEXT,
      collected,
    );
    expect(collected.map((r) => r.path)).toEqual([
      '/organizations/:orgId/settings',
      '/organizations/:orgId/settings/mcp-servers',
      '/organizations/:orgId/settings/mcp-servers/:id',
    ]);
  });

  it('exempts only the exact full path, not a bare segment reused elsewhere', () => {
    // '/settings/profile' is exempt because it edits the signed-in user's own
    // row. A future unguarded 'profile' child under an ORG-scoped layout is a
    // different, cross-tenant route and must NOT inherit that exemption.
    const collected: CollectedRoute[] = [];
    collectRoutes(
      [
        { path: '/settings', children: [{ path: 'profile' }] },
        { path: '/organizations/:orgId/settings', children: [{ path: 'profile' }] },
      ],
      ROOT_CONTEXT,
      collected,
    );
    const unguarded = collected.filter((r) => !EXEMPT_PATHS.has(r.path) && !r.guarded);
    expect(unguarded.map((r) => r.path)).toEqual(['/organizations/:orgId/settings/profile']);
  });
});
