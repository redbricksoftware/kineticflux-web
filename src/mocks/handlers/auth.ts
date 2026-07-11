import { http, HttpResponse } from 'msw';
import { findUserByEmail, findUserById, MOCK_PASSWORD } from '../fixtures/users';
import { findMembershipsByUserId } from '../fixtures/memberships';
import { computeUserPermissions, signMockAccessToken, makeMockRefreshToken } from '../fixtures/jwt';
// Type-only imports so handler response shapes can't silently drift from the
// real DTOs (W28b). MUST be type-only and use the public exports-map subpath
// (NOT the root barrel — it pulls NestJS/TypeORM and crashes the browser; and
// NOT a /dist/ path — the exports field is a closed list that rejects it).
import type {
  LoginResponseDTO,
  UserAccessResponseDTO,
} from '@kineticflux/shared-dto/auth/auth.dto';

const REFRESH_COOKIE = 'kf_refresh';
const refreshSessions = new Map<string, { userId: string }>();

function decodeBearer(authHeader: string | null): { sub: string } | null {
  if (!authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length);
  try {
    const payload = JSON.parse(atob(token.split('.')[1] ?? '')) as { sub?: string };
    // Guard empty/missing sub (mirrors _auth.ts line 22) so a malformed token
    // returns a clean 401 rather than 404 (web-15-F3).
    if (!payload.sub) return null;
    return { sub: payload.sub };
  } catch {
    return null;
  }
}

function setRefreshCookie(token: string): string {
  // Path=/auth scopes the cookie to auth endpoints only, and SameSite=Strict
  // mirrors svc exactly (the CSRF model in CLAUDE.md relies on it). Keep the
  // mock faithful to prod so local dev exercises the same cookie semantics.
  return `${REFRESH_COOKIE}=${token}; Path=/auth; HttpOnly; SameSite=Strict; Max-Age=2592000`;
}

function clearRefreshCookie(): string {
  return `${REFRESH_COOKIE}=; Path=/auth; HttpOnly; SameSite=Strict; Max-Age=0`;
}

export const authHandlers = [
  http.post('/auth/login', async ({ request }) => {
    const body = (await request.json()) as { emailOrUserName: string; password: string };
    const user = findUserByEmail(body.emailOrUserName);
    if (!user || body.password !== MOCK_PASSWORD || !user.isAccountActive) {
      return HttpResponse.json({ message: 'Invalid credentials' }, { status: 401 });
    }
    const accessToken = await signMockAccessToken(user.userId, user.emailOrUserName);
    const refreshToken = makeMockRefreshToken();
    refreshSessions.set(refreshToken, { userId: user.userId });
    const responseBody: LoginResponseDTO = {
      accessToken,
      user: {
        userId: user.userId,
        emailOrUserName: user.emailOrUserName,
        name: user.name,
        preferredLanguage: user.preferredLanguage,
        preferredTheme: user.preferredTheme,
        isAccountActive: user.isAccountActive,
        // Mock fixtures don't carry the flag (PL-1 is real-user-created-only in
        // practice); tests that need the forced-change path override this
        // handler with `server.use()` and set mustChangePassword: true.
        mustChangePassword: false,
      },
    };
    return HttpResponse.json(responseBody, {
      headers: { 'Set-Cookie': setRefreshCookie(refreshToken) },
    });
  }),

  http.post('/auth/refresh_token', async ({ cookies }) => {
    const refreshToken = cookies[REFRESH_COOKIE];
    const session = refreshToken ? refreshSessions.get(refreshToken) : undefined;
    if (!refreshToken || !session) {
      return HttpResponse.json({ message: 'Invalid refresh token' }, { status: 401 });
    }
    const user = findUserById(session.userId);
    if (!user) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    const accessToken = await signMockAccessToken(user.userId, user.emailOrUserName);
    const newRefresh = makeMockRefreshToken();
    refreshSessions.delete(refreshToken);
    refreshSessions.set(newRefresh, { userId: user.userId });
    const responseBody: LoginResponseDTO = {
      accessToken,
      user: {
        userId: user.userId,
        emailOrUserName: user.emailOrUserName,
        name: user.name,
        preferredLanguage: user.preferredLanguage,
        preferredTheme: user.preferredTheme,
        isAccountActive: user.isAccountActive,
        mustChangePassword: false,
      },
    };
    return HttpResponse.json(responseBody, {
      headers: { 'Set-Cookie': setRefreshCookie(newRefresh) },
    });
  }),

  http.post('/auth/logout', async ({ cookies }) => {
    const refreshToken = cookies[REFRESH_COOKIE];
    if (refreshToken) refreshSessions.delete(refreshToken);
    return new HttpResponse(null, { status: 204, headers: { 'Set-Cookie': clearRefreshCookie() } });
  }),

  http.get('/auth/profile', async ({ request }) => {
    const decoded = decodeBearer(request.headers.get('authorization'));
    if (!decoded) return HttpResponse.json({ message: 'Unauthorized' }, { status: 401 });
    const user = findUserById(decoded.sub);
    if (!user) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    // Shape must match ProfileResponse (useProfile.ts) — user fields nested
    // under `user` (WEB-TEST-004: this used to be a flat top-level object,
    // and `memberships` used to be computeUserPermissions()'s
    // UserPermissionEntry[] rather than the ProfileMembership[] shape
    // ProfilePage actually reads).
    return HttpResponse.json({
      user: {
        userId: user.userId,
        emailOrUserName: user.emailOrUserName,
        name: user.name,
        preferredLanguage: user.preferredLanguage,
        preferredTheme: user.preferredTheme,
        isAccountActive: user.isAccountActive,
        mustChangePassword: false,
      },
      memberships: findMembershipsByUserId(user.userId).map((m) => ({
        roleMembershipId: m.roleMembershipId,
        roleId: `role-${m.roleENUM}`,
        organizationId: m.organizationId,
        isActive: m.isActive,
      })),
    });
  }),

  http.get('/auth/useraccess', async ({ request }) => {
    const decoded = decodeBearer(request.headers.get('authorization'));
    if (!decoded) return HttpResponse.json({ message: 'Unauthorized' }, { status: 401 });
    const accessBody: UserAccessResponseDTO = {
      userPermissions: computeUserPermissions(decoded.sub),
    };
    return HttpResponse.json(accessBody);
  }),

  http.post('/auth/update-profile', async ({ request }) => {
    const decoded = decodeBearer(request.headers.get('authorization'));
    if (!decoded) return HttpResponse.json({ message: 'Unauthorized' }, { status: 401 });
    const body = (await request.json()) as { name?: string; preferredLanguage?: string; preferredTheme?: string };
    return HttpResponse.json({ ok: true, ...body });
  }),

  http.post('/auth/change-password', async ({ request, cookies }) => {
    const decoded = decodeBearer(request.headers.get('authorization'));
    if (!decoded) return HttpResponse.json({ message: 'Unauthorized' }, { status: 401 });
    const body = (await request.json()) as { oldPassword: string; newPassword: string };
    // PL-1 (Task 9): svc's real contract is 401 on a wrong CURRENT password
    // (400 is reserved for a new password that fails strength policy) —
    // ChangePasswordPage's error mapping keys off this distinction. This was
    // previously a 400 here (predating the PL-1 contract), which never
    // matched svc and would have shown the wrong inline error.
    if (body.oldPassword !== MOCK_PASSWORD) {
      return HttpResponse.json({ message: 'Old password incorrect' }, { status: 401 });
    }
    const user = findUserById(decoded.sub);
    if (!user) return HttpResponse.json({ message: 'Not found' }, { status: 404 });

    // Contract change (PL-1): 204 -> 200 { accessToken, user }, mirroring svc's
    // POST /auth/change-password. svc also rotates the refresh cookie on this
    // call the same way /auth/refresh_token does; mirror that here so a
    // change-password success followed by a later refresh isn't left holding
    // a stale/deleted session.
    const oldRefresh = cookies[REFRESH_COOKIE];
    if (oldRefresh) refreshSessions.delete(oldRefresh);
    const newRefresh = makeMockRefreshToken();
    refreshSessions.set(newRefresh, { userId: user.userId });

    const accessToken = await signMockAccessToken(user.userId, user.emailOrUserName);
    const responseBody: LoginResponseDTO = {
      accessToken,
      user: {
        userId: user.userId,
        emailOrUserName: user.emailOrUserName,
        name: user.name,
        preferredLanguage: user.preferredLanguage,
        preferredTheme: user.preferredTheme,
        isAccountActive: user.isAccountActive,
        // The whole point of this endpoint: the flag is cleared on success.
        mustChangePassword: false,
      },
    };
    return HttpResponse.json(responseBody, {
      headers: { 'Set-Cookie': setRefreshCookie(newRefresh) },
    });
  }),

  // Platform impersonation status — used by useImpersonationCurrent (called from
  // useActiveOrgId which is used by many components). The real svc contract
  // returns `null` (not `{ session: null }`) when there is no active session —
  // see svc getCurrent (platformImpersonation.service.spec.ts asserts toBeNull);
  // ImpersonationCurrentDTO.session is non-nullable, so the hook type is
  // `ImpersonationCurrentDTO | null`. Returning null lets org-resolution fall
  // through to the user's primary org and keeps the mock faithful to prod.
  http.get('/platform/impersonate/current', () => HttpResponse.json(null)),

  // Vault operations SSE stream — used by RotationProgressView and
  // MigrationProgressView. Returns a valid text/event-stream 200 response with
  // an empty body so MSW does not throw "no matching handler". Test files that
  // need SSE completion events should add their own server.use() handler on top.
  http.get('/organizations/:orgId/vault/events', () =>
    new HttpResponse(new ReadableStream(), {
      headers: { 'Content-Type': 'text/event-stream' },
    }),
  ),
];
