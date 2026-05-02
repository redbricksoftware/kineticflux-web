import { http, HttpResponse } from 'msw';
import { findUserByEmail, findUserById, MOCK_PASSWORD } from '../fixtures/users';
import { computeUserPermissions, signMockAccessToken, makeMockRefreshToken } from '../fixtures/jwt';

const refreshSessions = new Map<string, { userId: string }>();

function decodeBearer(authHeader: string | null): { sub: string } | null {
  if (!authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length);
  try {
    const payload = JSON.parse(atob(token.split('.')[1] ?? ''));
    return { sub: payload.sub };
  } catch {
    return null;
  }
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
    return HttpResponse.json({
      accessToken,
      refreshToken,
      user: {
        userId: user.userId,
        emailOrUserName: user.emailOrUserName,
        name: user.name,
        preferredLanguage: user.preferredLanguage,
        preferredTheme: user.preferredTheme,
      },
    });
  }),

  http.post('/auth/refresh_token', async ({ request }) => {
    const body = (await request.json()) as { refreshToken: string };
    const session = refreshSessions.get(body.refreshToken);
    if (!session) {
      return HttpResponse.json({ message: 'Invalid refresh token' }, { status: 401 });
    }
    const user = findUserById(session.userId);
    if (!user) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    const accessToken = await signMockAccessToken(user.userId, user.emailOrUserName);
    const newRefresh = makeMockRefreshToken();
    refreshSessions.delete(body.refreshToken);
    refreshSessions.set(newRefresh, { userId: user.userId });
    return HttpResponse.json({ accessToken, refreshToken: newRefresh });
  }),

  http.post('/auth/logout', async ({ request }) => {
    const body = (await request.json().catch(() => ({}))) as { refreshToken?: string };
    if (body.refreshToken) refreshSessions.delete(body.refreshToken);
    return new HttpResponse(null, { status: 204 });
  }),

  http.get('/auth/profile', async ({ request }) => {
    const decoded = decodeBearer(request.headers.get('authorization'));
    if (!decoded) return HttpResponse.json({ message: 'Unauthorized' }, { status: 401 });
    const user = findUserById(decoded.sub);
    if (!user) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    return HttpResponse.json({
      userId: user.userId,
      emailOrUserName: user.emailOrUserName,
      name: user.name,
      preferredLanguage: user.preferredLanguage,
      preferredTheme: user.preferredTheme,
      memberships: computeUserPermissions(user.userId),
    });
  }),

  http.get('/auth/useraccess', async ({ request }) => {
    const decoded = decodeBearer(request.headers.get('authorization'));
    if (!decoded) return HttpResponse.json({ message: 'Unauthorized' }, { status: 401 });
    return HttpResponse.json({ userPermissions: computeUserPermissions(decoded.sub) });
  }),

  http.post('/auth/update-profile', async ({ request }) => {
    const decoded = decodeBearer(request.headers.get('authorization'));
    if (!decoded) return HttpResponse.json({ message: 'Unauthorized' }, { status: 401 });
    const body = (await request.json()) as { name?: string; preferredLanguage?: string; preferredTheme?: string };
    return HttpResponse.json({ ok: true, ...body });
  }),

  http.post('/auth/change-password', async ({ request }) => {
    const decoded = decodeBearer(request.headers.get('authorization'));
    if (!decoded) return HttpResponse.json({ message: 'Unauthorized' }, { status: 401 });
    const body = (await request.json()) as { oldPassword: string; newPassword: string };
    if (body.oldPassword !== MOCK_PASSWORD) {
      return HttpResponse.json({ message: 'Old password incorrect' }, { status: 400 });
    }
    return new HttpResponse(null, { status: 204 });
  }),
];
