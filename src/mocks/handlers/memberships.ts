import { http, HttpResponse } from 'msw';
import { PermissionENUM, RoleENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { mockMemberships, type MockMembership } from '../fixtures/memberships';
import { findOrgById } from '../fixtures/organizations';
import { findUserById, mockUsers } from '../fixtures/users';
import {
  authError,
  callerHasPermissionForOrg,
  callerHasPlatformAdmin,
  requireBearer,
} from './_auth';

const ORG_ROLES: ReadonlySet<RoleENUM> = new Set([
  RoleENUM.VIEWER,
  RoleENUM.MEMBER,
  RoleENUM.OPERATOR,
  RoleENUM.ADMIN,
  RoleENUM.OWNER,
]);

/** Mirrors the shape returned by the real svc (joined user + role). */
interface MembershipSummaryResponse {
  roleMembershipId: string;
  userId: string;
  user: { userId: string; emailOrUserName: string; name: string; isAccountActive: boolean };
  roleId: string;
  role: { roleId: string; roleENUM: RoleENUM | null; name: string };
  organizationId: string | null;
  isActive: boolean;
  createdAt: string;
}

function toMembershipSummary(m: MockMembership): MembershipSummaryResponse | null {
  const u = findUserById(m.userId);
  if (!u) return null;
  return {
    roleMembershipId: m.roleMembershipId,
    userId: u.userId,
    user: {
      userId: u.userId,
      emailOrUserName: u.emailOrUserName,
      name: u.name,
      isAccountActive: u.isAccountActive,
    },
    roleId: `role-${m.roleENUM}`,
    role: { roleId: `role-${m.roleENUM}`, roleENUM: m.roleENUM, name: m.roleENUM },
    organizationId: m.organizationId,
    isActive: m.isActive,
    createdAt: m.createdAt,
  };
}

function genId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function canManageMembers(userId: string, orgId: string): boolean {
  return (
    callerHasPlatformAdmin(userId) ||
    callerHasPermissionForOrg(userId, orgId, PermissionENUM.MEMBERSHIP_MANAGE)
  );
}

export const membershipsHandlers = [
  http.get('/organizations/:orgId/memberships', ({ request, params }) => {
    const auth = requireBearer(request);
    if (!auth.ok) return authError(auth);
    const orgId = String(params.orgId);
    if (!findOrgById(orgId)) {
      return HttpResponse.json({ message: 'Organization not found' }, { status: 404 });
    }
    // Either platform admin or has MEMBERSHIP_MANAGE / ORGANIZATION_READ on this org.
    const canRead =
      callerHasPlatformAdmin(auth.sub) ||
      callerHasPermissionForOrg(auth.sub, orgId, PermissionENUM.MEMBERSHIP_MANAGE) ||
      callerHasPermissionForOrg(auth.sub, orgId, PermissionENUM.ORGANIZATION_READ);
    if (!canRead) return HttpResponse.json({ message: 'Forbidden' }, { status: 403 });

    const url = new URL(request.url);
    const search = (url.searchParams.get('search') ?? '').trim().toLowerCase();
    const roleFilter = url.searchParams.get('role');
    const page = Math.max(1, Number(url.searchParams.get('page') ?? '1') || 1);
    const pageSize = Math.max(
      1,
      Math.min(100, Number(url.searchParams.get('pageSize') ?? '20') || 20),
    );

    const orgMemberships = mockMemberships.filter((m) => m.organizationId === orgId);
    let summaries = orgMemberships
      .map(toMembershipSummary)
      .filter((s): s is MembershipSummaryResponse => s !== null);

    if (search) {
      summaries = summaries.filter(
        (s) =>
          s.user.name.toLowerCase().includes(search) ||
          s.user.emailOrUserName.toLowerCase().includes(search),
      );
    }
    if (roleFilter && ORG_ROLES.has(roleFilter as RoleENUM)) {
      summaries = summaries.filter((s) => s.role.roleENUM === roleFilter);
    }
    summaries.sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    const total = summaries.length;
    const start = (page - 1) * pageSize;
    const items = summaries.slice(start, start + pageSize);

    return HttpResponse.json({ items, total, page, pageSize });
  }),

  http.post('/organizations/:orgId/memberships', async ({ request, params }) => {
    const auth = requireBearer(request);
    if (!auth.ok) return authError(auth);
    const orgId = String(params.orgId);
    if (!findOrgById(orgId)) {
      return HttpResponse.json({ message: 'Organization not found' }, { status: 404 });
    }
    if (!canManageMembers(auth.sub, orgId)) {
      return HttpResponse.json({ message: 'Forbidden' }, { status: 403 });
    }

    const body = (await request.json()) as { userId?: string; roleENUM?: RoleENUM };
    if (!body.userId || !body.roleENUM) {
      return HttpResponse.json({ message: 'Missing fields' }, { status: 400 });
    }
    if (!ORG_ROLES.has(body.roleENUM)) {
      return HttpResponse.json({ message: 'Invalid org role' }, { status: 400 });
    }
    const target = mockUsers.find((u) => u.userId === body.userId);
    if (!target) {
      return HttpResponse.json({ message: 'User not found' }, { status: 404 });
    }
    if (
      mockMemberships.some(
        (m) => m.organizationId === orgId && m.userId === body.userId && m.isActive,
      )
    ) {
      return HttpResponse.json({ message: 'Already a member' }, { status: 409 });
    }
    const newMembership: MockMembership = {
      roleMembershipId: genId('m'),
      userId: body.userId,
      organizationId: orgId,
      roleENUM: body.roleENUM,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    mockMemberships.push(newMembership);
    const summary = toMembershipSummary(newMembership);
    return HttpResponse.json(summary, { status: 201 });
  }),

  http.patch(
    '/organizations/:orgId/memberships/:membershipId',
    async ({ request, params }) => {
      const auth = requireBearer(request);
      if (!auth.ok) return authError(auth);
      const orgId = String(params.orgId);
      const membershipId = String(params.membershipId);
      if (!findOrgById(orgId)) {
        return HttpResponse.json({ message: 'Organization not found' }, { status: 404 });
      }
      if (!canManageMembers(auth.sub, orgId)) {
        return HttpResponse.json({ message: 'Forbidden' }, { status: 403 });
      }
      const idx = mockMemberships.findIndex(
        (m) => m.roleMembershipId === membershipId && m.organizationId === orgId,
      );
      if (idx === -1) {
        return HttpResponse.json({ message: 'Membership not found' }, { status: 404 });
      }
      const target = mockMemberships[idx]!;
      const body = (await request.json()) as { roleENUM?: RoleENUM; isActive?: boolean };
      if (typeof body.roleENUM === 'string') {
        if (!ORG_ROLES.has(body.roleENUM)) {
          return HttpResponse.json({ message: 'Invalid org role' }, { status: 400 });
        }
        target.roleENUM = body.roleENUM;
      }
      if (typeof body.isActive === 'boolean') {
        target.isActive = body.isActive;
      }
      const summary = toMembershipSummary(target);
      return HttpResponse.json(summary);
    },
  ),

  http.delete('/organizations/:orgId/memberships/:membershipId', ({ request, params }) => {
    const auth = requireBearer(request);
    if (!auth.ok) return authError(auth);
    const orgId = String(params.orgId);
    const membershipId = String(params.membershipId);
    if (!findOrgById(orgId)) {
      return HttpResponse.json({ message: 'Organization not found' }, { status: 404 });
    }
    if (!canManageMembers(auth.sub, orgId)) {
      return HttpResponse.json({ message: 'Forbidden' }, { status: 403 });
    }
    const idx = mockMemberships.findIndex(
      (m) => m.roleMembershipId === membershipId && m.organizationId === orgId,
    );
    if (idx === -1) {
      return HttpResponse.json({ message: 'Membership not found' }, { status: 404 });
    }
    mockMemberships.splice(idx, 1);
    return new HttpResponse(null, { status: 204 });
  }),
];
