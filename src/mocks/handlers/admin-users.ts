import { http, HttpResponse } from 'msw';
import { PermissionENUM, RoleENUM } from '@kineticflux/shared-dto/enums/index';
import { mockUsers, type MockUser } from '../fixtures/users';
import { mockMemberships, type MockMembership } from '../fixtures/memberships';
import { ROLE_PERMISSIONS } from '../fixtures/permissions';

interface BearerInfo {
  sub: string;
}

function decodeBearer(authHeader: string | null): BearerInfo | null {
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

function callerHasPlatformAdmin(userId: string): boolean {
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

function callerHasSuperAdmin(userId: string): boolean {
  const memberships = mockMemberships.filter(
    (m) => m.userId === userId && m.organizationId === null && m.isActive,
  );
  return memberships.some((m) =>
    ROLE_PERMISSIONS[m.roleENUM].includes(PermissionENUM.SUPER_ADMIN_SUPER_ADMIN),
  );
}

type AuthFailure = { ok: false; status: 401 | 403; message: string };
type AuthSuccess = { ok: true; sub: string };

function authorize(request: Request, requireSuper = false): AuthFailure | AuthSuccess {
  const decoded = decodeBearer(request.headers.get('authorization'));
  if (!decoded) return { ok: false, status: 401, message: 'Unauthorized' };
  if (requireSuper) {
    if (!callerHasSuperAdmin(decoded.sub)) {
      return { ok: false, status: 403, message: 'Forbidden' };
    }
  } else if (!callerHasPlatformAdmin(decoded.sub)) {
    return { ok: false, status: 403, message: 'Forbidden' };
  }
  return { ok: true, sub: decoded.sub };
}

function authError(failure: AuthFailure) {
  return HttpResponse.json({ message: failure.message }, { status: failure.status });
}

interface UserSummaryResponse {
  userId: string;
  emailOrUserName: string;
  name: string;
  isAccountActive: boolean;
  preferredLanguage?: string;
  preferredTheme?: string;
  createdAt: string;
  platformRole: RoleENUM | null;
}

function platformRoleForUser(userId: string): RoleENUM | null {
  const m = mockMemberships.find(
    (mm) => mm.userId === userId && mm.organizationId === null && mm.isActive,
  );
  return m ? m.roleENUM : null;
}

function toUserSummary(u: MockUser): UserSummaryResponse {
  return {
    userId: u.userId,
    emailOrUserName: u.emailOrUserName,
    name: u.name,
    isAccountActive: u.isAccountActive,
    preferredLanguage: u.preferredLanguage,
    preferredTheme: u.preferredTheme,
    createdAt: u.createdAt,
    platformRole: platformRoleForUser(u.userId),
  };
}

function toMembershipSummary(m: MockMembership) {
  return {
    roleMembershipId: m.roleMembershipId,
    roleENUM: m.roleENUM,
    organizationId: m.organizationId,
    isActive: m.isActive,
    createdAt: m.createdAt,
  };
}

function genId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export const adminUsersHandlers = [
  http.get('/admin/users', ({ request }) => {
    const auth = authorize(request);
    if (!auth.ok) return authError(auth);

    const url = new URL(request.url);
    const search = (url.searchParams.get('search') ?? '').trim().toLowerCase();
    const status = url.searchParams.get('status'); // 'active' | 'inactive' | null
    const platformRole = url.searchParams.get('platformRole'); // 'PLATFORM_ADMIN' | 'SUPER_ADMIN' | 'NONE' | null
    const page = Math.max(1, Number(url.searchParams.get('page') ?? '1') || 1);
    const pageSize = Math.max(1, Math.min(100, Number(url.searchParams.get('pageSize') ?? '20') || 20));

    let filtered = mockUsers.slice();
    if (search) {
      filtered = filtered.filter(
        (u) =>
          u.name.toLowerCase().includes(search) ||
          u.emailOrUserName.toLowerCase().includes(search),
      );
    }
    if (status === 'active') filtered = filtered.filter((u) => u.isAccountActive);
    else if (status === 'inactive') filtered = filtered.filter((u) => !u.isAccountActive);

    if (platformRole) {
      if (platformRole === 'NONE') {
        filtered = filtered.filter((u) => platformRoleForUser(u.userId) === null);
      } else if (platformRole === RoleENUM.PLATFORM_ADMIN || platformRole === RoleENUM.SUPER_ADMIN) {
        filtered = filtered.filter((u) => platformRoleForUser(u.userId) === platformRole);
      }
    }

    // Stable sort by createdAt asc
    filtered.sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    const total = filtered.length;
    const start = (page - 1) * pageSize;
    const items = filtered.slice(start, start + pageSize).map(toUserSummary);

    return HttpResponse.json({ items, total, page, pageSize });
  }),

  http.get('/admin/users/:userId', ({ request, params }) => {
    const auth = authorize(request);
    if (!auth.ok) return authError(auth);
    const userId = String(params.userId);
    const u = mockUsers.find((x) => x.userId === userId);
    if (!u) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    const memberships = mockMemberships
      .filter((m) => m.userId === userId)
      .map(toMembershipSummary);
    return HttpResponse.json({
      ...toUserSummary(u),
      memberships,
      hasOwnPassword: u.password !== null,
    });
  }),

  http.post('/admin/users', async ({ request }) => {
    const auth = authorize(request);
    if (!auth.ok) return authError(auth);
    const body = (await request.json()) as {
      emailOrUserName: string;
      name: string;
      temporaryPassword?: string;
    };
    if (!body.emailOrUserName || !body.name) {
      return HttpResponse.json({ message: 'Missing fields' }, { status: 400 });
    }
    if (body.temporaryPassword) {
      return HttpResponse.json({ message: 'temporaryPassword is no longer accepted' }, { status: 400 });
    }
    if (mockUsers.some((u) => u.emailOrUserName === body.emailOrUserName)) {
      return HttpResponse.json({ message: 'Email already in use' }, { status: 409 });
    }
    const now = new Date().toISOString();
    const newUser: MockUser = {
      userId: genId('u'),
      emailOrUserName: body.emailOrUserName,
      name: body.name,
      isAccountActive: true,
      preferredLanguage: 'en',
      preferredTheme: 'light',
      notificationPreferences: {},
      createdAt: now,
      updatedAt: now,
      password: null,
    };
    mockUsers.push(newUser);
    return HttpResponse.json({ ...toUserSummary(newUser), setPasswordLinkSent: true, mailSetUp: true }, { status: 201 });
  }),

  http.post('/admin/users/:userId/set-password-link', ({ request, params }) => {
    const auth = authorize(request);
    if (!auth.ok) return authError(auth);
    const u = mockUsers.find((x) => x.userId === String(params.userId));
    if (!u) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    if (!u.isAccountActive) {
      return HttpResponse.json({ code: 'ACCOUNT_CLOSED', message: 'This account is closed.' }, { status: 409 });
    }
    if (u.password !== null) {
      return HttpResponse.json({ code: 'PASSWORD_ALREADY_SET', message: 'This person has set a password.' }, { status: 409 });
    }
    return HttpResponse.json({ setPasswordLinkSent: true, mailSetUp: true });
  }),

  http.patch('/admin/users/:userId', async ({ request, params }) => {
    const auth = authorize(request);
    if (!auth.ok) return authError(auth);
    const userId = String(params.userId);
    const u = mockUsers.find((x) => x.userId === userId);
    if (!u) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    const body = (await request.json()) as { name?: string; isAccountActive?: boolean };
    if (typeof body.name === 'string') u.name = body.name;
    if (typeof body.isAccountActive === 'boolean') u.isAccountActive = body.isAccountActive;
    u.updatedAt = new Date().toISOString();
    return HttpResponse.json(toUserSummary(u));
  }),

  http.post('/admin/users/:userId/platform-role', async ({ request, params }) => {
    const auth = authorize(request);
    if (!auth.ok) return authError(auth);
    const userId = String(params.userId);
    const u = mockUsers.find((x) => x.userId === userId);
    if (!u) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    const body = (await request.json()) as { roleENUM: RoleENUM };
    if (body.roleENUM !== RoleENUM.PLATFORM_ADMIN && body.roleENUM !== RoleENUM.SUPER_ADMIN) {
      return HttpResponse.json({ message: 'Invalid role' }, { status: 400 });
    }
    if (body.roleENUM === RoleENUM.SUPER_ADMIN && !callerHasSuperAdmin(auth.sub)) {
      return HttpResponse.json(
        { message: 'Only SUPER_ADMIN can grant SUPER_ADMIN' },
        { status: 403 },
      );
    }
    if (
      mockMemberships.some(
        (m) =>
          m.userId === userId &&
          m.organizationId === null &&
          m.roleENUM === body.roleENUM &&
          m.isActive,
      )
    ) {
      return HttpResponse.json({ message: 'Role already granted' }, { status: 409 });
    }
    const m: MockMembership = {
      roleMembershipId: genId('m'),
      userId,
      organizationId: null,
      roleENUM: body.roleENUM,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    mockMemberships.push(m);
    return HttpResponse.json(toMembershipSummary(m), { status: 201 });
  }),

  http.delete('/admin/users/:userId/platform-role/:roleMembershipId', ({ request, params }) => {
    const auth = authorize(request);
    if (!auth.ok) return authError(auth);
    const userId = String(params.userId);
    const roleMembershipId = String(params.roleMembershipId);
    const idx = mockMemberships.findIndex(
      (m) =>
        m.roleMembershipId === roleMembershipId &&
        m.userId === userId &&
        m.organizationId === null,
    );
    if (idx === -1) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    const target = mockMemberships[idx]!;
    if (target.roleENUM === RoleENUM.SUPER_ADMIN && !callerHasSuperAdmin(auth.sub)) {
      return HttpResponse.json(
        { message: 'Only SUPER_ADMIN can revoke SUPER_ADMIN' },
        { status: 403 },
      );
    }
    mockMemberships.splice(idx, 1);
    return new HttpResponse(null, { status: 204 });
  }),
];
