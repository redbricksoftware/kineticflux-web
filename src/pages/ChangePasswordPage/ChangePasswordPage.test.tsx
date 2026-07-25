import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import type * as ReactRouter from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore, type AuthUser } from '@/auth/authStore';
import { MOCK_PASSWORD } from '@/mocks/fixtures/users';
import { signMockAccessToken } from '@/mocks/fixtures/jwt';
import { server } from '@/mocks/server';
import { ChangePasswordPage } from './ChangePasswordPage';

const navigateMock = vi.fn();
vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactRouter>();
  return {
    ...actual,
    useNavigate: () => navigateMock,
  };
});

// bryce@acme.com is a real seeded user (src/mocks/fixtures/users.ts) so the
// REAL msw `/auth/login` + `/auth/change-password` handlers (findUserByEmail /
// findUserById) resolve it — this test drives those handlers for real rather
// than mocking useChangePassword (WEB-TEST-012-style reviewer note from Task
// 8: the change-password handler had zero executing coverage).
const USERNAME = 'bryce@acme.com';

// A random-looking 16-char mixed passphrase; zxcvbn scores this high enough
// to clear the server-side strength gate (mirrors ProfilePage's own test fixture).
const STRONG_PASSWORD = 'Tqm7!v9Lp$4Zx2Rw';

// Goes through the REAL `/auth/login` handler (not a hand-rolled setState)
// so the mock's `kf_refresh` cookie is actually set. `client.ts`'s response
// interceptor auto-retries ANY non-excluded 401 (change-password included)
// through a real `/auth/refresh_token` round-trip before rethrowing; without
// a valid refresh cookie that retry itself 401s, and the interceptor's
// invalid-refresh branch logs the user out — masking the very 401 this test
// means to observe. A real login sidesteps that entirely.
async function seedUser(overrides: Partial<AuthUser> = {}): Promise<string> {
  await useAuthStore.getState().login({ emailOrUserName: USERNAME, password: MOCK_PASSWORD });
  const session = useAuthStore.getState();
  useAuthStore.setState({
    user: { ...(session.user as AuthUser), mustChangePassword: true, ...overrides },
  });
  return session.accessToken as string;
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/change-password']}>
        <ChangePasswordPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function fillForm(current: string, next: string, confirm: string) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText(/current \(temporary\) password/i), current);
  await user.type(screen.getByLabelText(/^new password$/i), next);
  await user.type(screen.getByLabelText(/confirm new password/i), confirm);
  return user;
}

describe('ChangePasswordPage', () => {
  beforeEach(() => {
    useAuthStore.getState().reset();
    navigateMock.mockReset();
  });

  it('renders current/new/confirm fields and the submit button for a flagged user', async () => {
    await seedUser();
    renderPage();

    expect(screen.getByLabelText(/current \(temporary\) password/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^new password$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/confirm new password/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /set password and continue/i })).toBeInTheDocument();
  });

  it('does not render the form when the user is not flagged mustChangePassword (self-redirect)', async () => {
    await seedUser({ mustChangePassword: false });
    renderPage();

    expect(screen.queryByRole('button', { name: /set password and continue/i })).not.toBeInTheDocument();
  });

  it('happy path: submits through the REAL msw handler, applies the new session, and navigates to /home', async () => {
    await seedUser();
    renderPage();

    const user = await fillForm(MOCK_PASSWORD, STRONG_PASSWORD, STRONG_PASSWORD);
    await user.click(screen.getByRole('button', { name: /set password and continue/i }));

    await waitFor(() => {
      expect(navigateMock).toHaveBeenCalledWith('/home', { replace: true });
    });

    // The real handler's response drove applySession — confirm the store
    // actually reflects the fresh session (flag cleared), not just that the
    // mutation resolved. (Not asserting the token literally changed: the mock
    // signer is deterministic to the second, so two tokens minted for the
    // same user within the same test can be byte-identical — a mock-fixture
    // limitation, not something this test should encode as behavior.)
    const s = useAuthStore.getState();
    expect(s.user?.mustChangePassword).toBe(false);
    expect(s.accessToken).toBeTruthy();
  });

  it('shows the wrongCurrent inline error on a 401 from the real handler, does not navigate, and does not touch /auth/refresh_token', async () => {
    await seedUser();
    // WEB-BUG-001: /auth/change-password is on client.ts's no-refresh
    // allowlist (a 401 there means "wrong current password", not a stale
    // token), so this must resolve WITHOUT the interceptor ever calling
    // /auth/refresh_token. Spy on the real msw handler rather than mock it
    // away, so a regression that re-adds the refresh-then-retry round-trip
    // for this endpoint fails this assertion instead of silently passing
    // (the wrong-password error would still eventually surface either way,
    // since `_retry` blocks a second attempt — refreshCallCount is what
    // actually catches the regression).
    let refreshCallCount = 0;
    server.use(
      http.post('/auth/refresh_token', async () => {
        refreshCallCount += 1;
        const session = useAuthStore.getState();
        const accessToken = await signMockAccessToken(session.user!.userId, USERNAME);
        return HttpResponse.json({ accessToken, user: session.user });
      }),
    );
    renderPage();

    const user = await fillForm('wrong-old-password', STRONG_PASSWORD, STRONG_PASSWORD);
    await user.click(screen.getByRole('button', { name: /set password and continue/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/that current password is incorrect/i);
    expect(navigateMock).not.toHaveBeenCalled();
    expect(useAuthStore.getState().user?.mustChangePassword).toBe(true);
    expect(refreshCallCount).toBe(0);
  });

  it('shows a mismatch error and does not submit when new/confirm differ', async () => {
    await seedUser();
    renderPage();

    const user = await fillForm(MOCK_PASSWORD, STRONG_PASSWORD, `${STRONG_PASSWORD}x`);
    await user.click(screen.getByRole('button', { name: /set password and continue/i }));

    expect(await screen.findByText(/passwords do not match/i)).toBeInTheDocument();
    expect(navigateMock).not.toHaveBeenCalled();
  });

  // Task 9 reviewer follow-up: mirrors ProfilePage.test.tsx's
  // 'surfaces the server-provided message when changePassword rejects with a
  // 400' case, but drives the REAL msw handler (not a mocked useChangePassword)
  // for the same reason the rest of this file does — zero executing coverage
  // of the actual handler-to-messageFor path otherwise. 400 here stands in for
  // svc's new-password-fails-strength-policy branch (401 is reserved for a
  // wrong CURRENT password, asserted above).
  it('surfaces the server-provided message when changePassword rejects with a 400', async () => {
    await seedUser();
    server.use(
      http.post('/auth/change-password', () =>
        HttpResponse.json({ message: 'New password does not meet strength requirements' }, { status: 400 }),
      ),
    );
    renderPage();

    const user = await fillForm(MOCK_PASSWORD, STRONG_PASSWORD, STRONG_PASSWORD);
    await user.click(screen.getByRole('button', { name: /set password and continue/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('New password does not meet strength requirements');
    expect(navigateMock).not.toHaveBeenCalled();
    expect(useAuthStore.getState().user?.mustChangePassword).toBe(true);
  });
});
