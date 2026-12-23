import { useLocation, useParams } from 'react-router';
import { useImpersonationCurrent } from '@/api/platform/useImpersonationCurrent';
import { useActiveOrgStore } from '@/stores/activeOrgStore';
import { useAuthStore } from './authStore';

// Routes that show org-scoped data but don't yet carry :orgId in the URL.
// When these get folded under /organizations/:orgId/... (per CLAUDE.md), this
// list goes away and the :orgId param resolution covers them.
const ORG_SCOPED_PATH_PREFIXES = ['/assist', '/flows', '/home', '/logs', '/schedules', '/secrets', '/quotes'];

function pathIsOrgScoped(pathname: string): boolean {
  return ORG_SCOPED_PATH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** The organization the user chose, if they are a member of it, else their first one. */
function useOwnOrgId(): string | null {
  const explicitOrgId = useActiveOrgStore((s) => s.explicitOrgId);
  // Select the array by reference (stable across renders unless memberships
  // actually change) and derive primitives below — selecting a freshly-mapped
  // array here would break zustand's Object.is render gate.
  const userPermissions = useAuthStore((s) => s.userPermissions);
  // Only honor an explicit selection the user is actually a member of, so a
  // stale/invalid choice can never route them to an org they can't access.
  const isMemberOfExplicit =
    explicitOrgId !== null &&
    userPermissions.some((e) => e.organizationId === explicitOrgId);
  if (isMemberOfExplicit) return explicitOrgId;
  // Fallback: the user's first non-null membership. A multi-org user with no
  // explicit choice still resolves here (documented arbitrary-but-stable
  // behavior); a single-org user always resolves to their one org.
  return userPermissions.find((e) => e.organizationId !== null)?.organizationId ?? null;
}

/**
 * Resolves the active orgId for the current route, or null when the page is
 * platform-level (e.g. /admin/users, /admin/organizations list, /settings/profile).
 *
 * Resolution order:
 *   1. :orgId URL param (e.g. /admin/organizations/:orgId) — explicit deep-links win
 *   2. Active impersonation session targetOrgId (so platform admins driving the
 *      SPA route under another org's identity hit that org's endpoints, not their own)
 *   3. The user's EXPLICIT active-org selection, IF they are a member of it — so a
 *      multi-org user who chose an org gets their choice instead of an arbitrary one
 *   4. User's primary org membership for known org-scoped routes (/flows[/:id])
 *   5. null
 */
export function useActiveOrgId(): string | null {
  const params = useParams();
  const { pathname } = useLocation();
  const impersonationTargetOrgId = useImpersonationCurrent().data?.session?.targetOrgId ?? null;
  const ownOrgId = useOwnOrgId();

  if (params.orgId) return params.orgId;
  if (impersonationTargetOrgId) return impersonationTargetOrgId;
  if (pathIsOrgScoped(pathname)) {
    return ownOrgId;
  }
  return null;
}

/**
 * The organization that the links to organization pages lead to: the active one, and on a page
 * that has none (/settings/profile, /admin, /platform) the user's own. Not for the data of a page.
 */
export function useNavOrgId(): string | null {
  const activeOrgId = useActiveOrgId();
  const ownOrgId = useOwnOrgId();
  return activeOrgId ?? ownOrgId;
}
