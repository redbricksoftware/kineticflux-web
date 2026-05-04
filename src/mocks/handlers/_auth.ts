import { HttpResponse } from 'msw';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { mockMemberships } from '../fixtures/memberships';
import { ROLE_PERMISSIONS } from '../fixtures/permissions';

/**
 * Shared bearer-auth + permission helpers used across the admin/orgs/memberships
 * MSW handlers. The decoded JWT we produce in `fixtures/jwt.ts` is just JSON
 * with three base64-url segments, so this is a pure parse — no signature check.
 */

export interface BearerInfo {
  sub: string;
}

export function decodeBearer(authHeader: string | null): BearerInfo | null {
  if (!authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length);
  try {
    const payload = JSON.parse(atob(token.split('.')[1] ?? '')) as { sub?: string };
    if (!payload.sub) return null;
    return { sub: payload.sub };
  } catch {
    return null;
  }
}

export function callerHasPlatformAdmin(userId: string): boolean {
  const memberships = mockMemberships.filter(
    (m) => m.userId === userId && m.organizationId === null && m.isActive,
  );
  return memberships.some((m) => {
    const perms = ROLE_PERMISSIONS[m.roleENUM];
    return (
      perms.includes(PermissionENUM.PLATFORM_ADMIN) ||
      perms.includes(PermissionENUM.SUPER_ADMIN_SUPER_ADMIN)
    );
  });
}

export function callerHasSuperAdmin(userId: string): boolean {
  const memberships = mockMemberships.filter(
    (m) => m.userId === userId && m.organizationId === null && m.isActive,
  );
  return memberships.some((m) =>
    ROLE_PERMISSIONS[m.roleENUM].includes(PermissionENUM.SUPER_ADMIN_SUPER_ADMIN),
  );
}

/**
 * Returns true if the caller has the given permission either:
 *  - platform-wide (any platform-level membership grants it), or
 *  - scoped to the given orgId.
 */
export function callerHasPermissionForOrg(
  userId: string,
  orgId: string,
  perm: PermissionENUM,
): boolean {
  const memberships = mockMemberships.filter((m) => m.userId === userId && m.isActive);
  return memberships.some((m) => {
    const perms = ROLE_PERMISSIONS[m.roleENUM];
    if (m.organizationId === null) return perms.includes(perm);
    return m.organizationId === orgId && perms.includes(perm);
  });
}

export type AuthFailure = { ok: false; status: 401 | 403; message: string };
export type AuthSuccess = { ok: true; sub: string };

export function requireBearer(request: Request): AuthFailure | AuthSuccess {
  const decoded = decodeBearer(request.headers.get('authorization'));
  if (!decoded) return { ok: false, status: 401, message: 'Unauthorized' };
  return { ok: true, sub: decoded.sub };
}

export function authError(failure: AuthFailure) {
  return HttpResponse.json({ message: failure.message }, { status: failure.status });
}
