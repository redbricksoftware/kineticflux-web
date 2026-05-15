import { useLocation, useParams } from 'react-router';
import { useAuthStore } from './authStore';

// Routes that show org-scoped data but don't yet carry :orgId in the URL.
// When these get folded under /organizations/:orgId/... (per CLAUDE.md), this
// list goes away and the :orgId param resolution covers them.
const ORG_SCOPED_PATH_PREFIXES = ['/flows', '/home', '/logs', '/schedules', '/secrets', '/quotes'];

function pathIsOrgScoped(pathname: string): boolean {
  return ORG_SCOPED_PATH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Resolves the active orgId for the current route, or null when the page is
 * platform-level (e.g. /admin/users, /admin/organizations list, /settings/profile).
 *
 * Resolution order:
 *   1. :orgId URL param (e.g. /admin/organizations/:orgId)
 *   2. User's primary org membership for known org-scoped routes (/flows[/:id])
 *   3. null
 */
export function useActiveOrgId(): string | null {
  const params = useParams();
  const { pathname } = useLocation();
  const primaryOrgId = useAuthStore(
    (s) => s.userPermissions.find((e) => e.organizationId !== null)?.organizationId ?? null,
  );

  if (params.orgId) return params.orgId;
  if (pathIsOrgScoped(pathname)) return primaryOrgId;
  return null;
}
