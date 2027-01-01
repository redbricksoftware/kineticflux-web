import * as loadPageModule from '@/auth/loadPage';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router';
import { RoleENUM } from '@kineticflux/shared-dto/enums/index';
import { useAuthStore } from '@/auth/authStore';
import { useActiveOrgStore } from '@/stores/activeOrgStore';
import { server } from '@/mocks/server';
import { AcceptInvitationPage } from './AcceptInvitationPage';

const INVITED_ORG_ID = '01950000-0000-7000-8000-0000000000aa';

function makeFakeJwt(userId: string, email: string): string {
  const encode = (obj: unknown) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
    sub: userId,
    username: email,
    userPermissions: [],
    exp: Math.floor(Date.now() / 1000) + 3600,
  })}.sig`;
}

function renderInvite(initialEntry = '/invite#token=secret-token-123') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/invite" element={<AcceptInvitationPage />} />
          <Route path="/home" element={<div data-testid="home-page">Home</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('AcceptInvitationPage', () => {
  beforeEach(() => {
    useAuthStore.getState().reset();
    useActiveOrgStore.setState({ explicitOrgId: null });
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
  });

  it('strips token from URL immediately and keeps it out of browser storage', async () => {
    const replaceState = vi.spyOn(window.history, 'replaceState');
    server.use(
      http.post('/invitations/preview', () =>
        HttpResponse.json({ status: 'invalid' }),
      ),
    );

    renderInvite('/invite#token=secret-token-123');

    await screen.findByText(/no longer valid/i);
    expect(replaceState).toHaveBeenCalledWith(null, '', '/invite');
    expect(JSON.stringify(localStorage)).not.toContain('secret-token-123');
    expect(JSON.stringify(sessionStorage)).not.toContain('secret-token-123');
  });

  it.each([
    ['/invite', /missing an invitation token/i],
  ])('shows missing-token message for %s', async (entry, expected) => {
    renderInvite(entry);
    expect(await screen.findByRole('alert')).toHaveTextContent(expected);
  });

  it.each([
    ['invalid', /no longer valid/i],
    ['expired', /expired/i],
    ['used', /already been used/i],
  ] as const)('renders distinct message for preview status "%s"', async (status, expected) => {
    server.use(
      http.post('/invitations/preview', () => HttpResponse.json({ status })),
    );

    renderInvite('/invite#token=tok-status');
    expect(await screen.findByRole('alert')).toHaveTextContent(expected);
  });

  it('handles existing account: inline sign-in, accept, refreshes token before opening org', async () => {
    const sequence: string[] = [];
    const refreshSpy = vi
      .spyOn(useAuthStore.getState(), 'refreshAccessToken')
      .mockImplementation(async () => {
        sequence.push('refresh');
        return makeFakeJwt('u-ada', 'ada@example.com');
      });
    server.use(
      http.post('/invitations/preview', () =>
        HttpResponse.json({
          status: 'valid',
          organizationName: 'Northwind Labs',
          roleENUM: RoleENUM.OPERATOR,
          email: 'ada@example.com',
          expiresAt: '2027-01-08T00:00:00.000Z',
          hasAccount: true,
        }),
      ),
      http.post('/auth/login', () =>
        HttpResponse.json({
          accessToken: makeFakeJwt('u-ada', 'ada@example.com'),
          user: {
            userId: 'u-ada',
            emailOrUserName: 'ada@example.com',
            name: 'Ada Lovelace',
            role: null,
            mustChangePassword: false,
            permissions: [],
          },
        }),
      ),
      http.post('/invitations/accept', async ({ request }) => {
        sequence.push('accept');
        const body = (await request.json()) as { token: string };
        expect(body.token).toBe('tok-existing');
        return HttpResponse.json({
          organizationId: INVITED_ORG_ID,
          roleENUM: RoleENUM.OPERATOR,
          roleMembershipId: 'mem-1',
        });
      }),
    );

    renderInvite('/invite#token=tok-existing');

    await screen.findByText(/Northwind Labs/);
    expect(screen.getByText('Operator')).toBeInTheDocument();
    expect(screen.queryByText(/\bOPERATOR\b/)).not.toBeInTheDocument();
    expect(screen.getByText(/Can start, stop and follow runs/i)).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Password'), 'correct-horse');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    const acceptBtn = await screen.findByRole('button', { name: 'Accept invitation' });
    await userEvent.click(acceptBtn);

    await screen.findByTestId('home-page');
    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(sequence).toEqual(['accept', 'refresh']);
    expect(useActiveOrgStore.getState().explicitOrgId).toBe(INVITED_ORG_ID);
  });

  it('loads the app again when the session cannot be renewed after joining, and never asks to accept twice', async () => {
    vi.spyOn(useAuthStore.getState(), 'refreshAccessToken').mockRejectedValue(new Error('offline'));
    const load = vi.spyOn(loadPageModule, 'loadPage').mockImplementation(() => {});
    useAuthStore.setState({
      isAuthenticated: true,
      user: { userId: 'u-ada', emailOrUserName: 'ada@example.com', name: 'Ada', preferredTheme: 'light', mustChangePassword: false },
    });
    server.use(
      http.post('/invitations/preview', () =>
        HttpResponse.json({ status: 'valid', organizationName: 'Northwind Labs', roleENUM: RoleENUM.MEMBER, email: 'ada@example.com', expiresAt: '2027-01-08T00:00:00.000Z', hasAccount: true }),
      ),
      http.post('/invitations/accept', () =>
        HttpResponse.json({ organizationId: INVITED_ORG_ID, roleENUM: RoleENUM.MEMBER, roleMembershipId: 'mem-1' }),
      ),
    );
    renderInvite('/invite#token=tok-renew');
    await userEvent.click(await screen.findByRole('button', { name: 'Accept invitation' }));
    await waitFor(() => expect(load).toHaveBeenCalledWith('/home'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(useActiveOrgStore.getState().explicitOrgId).toBe(INVITED_ORG_ID);
  });

  it('does not call a server that is away a wrong password, and can check the invitation again', async () => {
    let asked = 0;
    server.use(
      http.post('/invitations/preview', () => {
        asked += 1;
        if (asked === 1) return new HttpResponse(null, { status: 503 });
        return HttpResponse.json({ status: 'valid', organizationName: 'Northwind Labs', roleENUM: RoleENUM.MEMBER, email: 'ada@example.com', expiresAt: '2027-01-08T00:00:00.000Z', hasAccount: true });
      }),
      http.post('/auth/login', () => new HttpResponse(null, { status: 503 })),
    );
    renderInvite('/invite#token=tok-away');
    await userEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    await userEvent.type(await screen.findByLabelText('Password'), 'correct-horse');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).not.toHaveTextContent(/invalid|incorrect|wrong/i);
  });

  it('handles new account creation and validates input before submitting', async () => {
    let submitted: unknown = null;
    server.use(
      http.post('/invitations/preview', () =>
        HttpResponse.json({
          status: 'valid',
          organizationName: 'Northwind Labs',
          roleENUM: RoleENUM.MEMBER,
          email: 'newbie@example.com',
          expiresAt: '2027-01-08T00:00:00.000Z',
          hasAccount: false,
        }),
      ),
      http.post('/invitations/accept-new', async ({ request }) => {
        submitted = await request.json();
        return HttpResponse.json({
          organizationId: INVITED_ORG_ID,
          roleENUM: RoleENUM.MEMBER,
          roleMembershipId: 'mem-new',
          accessToken: makeFakeJwt('u-new', 'newbie@example.com'),
          user: {
            userId: 'u-new',
            emailOrUserName: 'newbie@example.com',
            name: 'New User',
            role: null,
            mustChangePassword: false,
            permissions: [],
          },
        });
      }),
    );

    renderInvite('/invite#token=tok-new-1');

    await screen.findByText(/Create your account/i);
    await userEvent.click(screen.getByRole('button', { name: 'Create account and accept' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Required/i);
    expect(submitted).toBeNull();

    await userEvent.type(screen.getByLabelText('Full name'), 'New User');
    await userEvent.type(screen.getByLabelText('New password'), 'short');
    await userEvent.type(screen.getByLabelText('Confirm new password'), 'short');
    await userEvent.click(screen.getByRole('button', { name: 'Create account and accept' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/at least 12/i);

    await userEvent.clear(screen.getByLabelText('New password'));
    await userEvent.type(screen.getByLabelText('New password'), 'Correct!Horse99Battery#Staple');
    await userEvent.clear(screen.getByLabelText('Confirm new password'));
    await userEvent.type(screen.getByLabelText('Confirm new password'), 'Different!Pass99#Staple');
    await userEvent.click(screen.getByRole('button', { name: 'Create account and accept' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/match/i);

    await userEvent.clear(screen.getByLabelText('Confirm new password'));
    await userEvent.type(screen.getByLabelText('Confirm new password'), 'Correct!Horse99Battery#Staple');
    await userEvent.click(screen.getByRole('button', { name: 'Create account and accept' }));

    await screen.findByTestId('home-page');
    expect(submitted).toEqual({
      token: 'tok-new-1',
      name: 'New User',
      password: 'Correct!Horse99Battery#Staple',
    });
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(useActiveOrgStore.getState().explicitOrgId).toBe(INVITED_ORG_ID);
  });

  it('shows wrong-account warning and signs out in place without losing the invitation token', async () => {
    useAuthStore.getState().applySession(makeFakeJwt('u-other', 'other@example.com'), {
      userId: 'u-other',
      emailOrUserName: 'other@example.com',
      name: 'Other User',
      preferredTheme: 'light',
      mustChangePassword: false,
    });

    server.use(
      http.post('/auth/logout', () => new HttpResponse(null, { status: 204 })),
      http.post('/invitations/preview', () =>
        HttpResponse.json({
          status: 'valid',
          organizationName: 'Northwind Labs',
          roleENUM: RoleENUM.MEMBER,
          email: 'ada@example.com',
          expiresAt: '2027-01-08T00:00:00.000Z',
          hasAccount: true,
        }),
      ),
    );

    renderInvite('/invite#token=tok-wrong');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/other@example.com/);
    expect(alert).toHaveTextContent(/ada@example.com/);

    await userEvent.click(screen.getByRole('button', { name: 'Sign out and continue' }));

    await waitFor(() => expect(useAuthStore.getState().isAuthenticated).toBe(false));
    expect(await screen.findByText(/Sign in as ada@example.com/i)).toBeInTheDocument();
  });

  it.each([
    ['ACCOUNT_CLOSED', /closed/i],
    ['INVITATION_EMAIL_MISMATCH', /different email address/i],
    ['INVITATION_INVALID', /no longer valid/i],
    ['INVITATION_EXPIRED', /expired/i],
    ['INVITATION_USED', /already been used/i],
    ['ALREADY_MEMBER', /already a member/i],
    ['FIRST_OWNER_HAS_STAFF_PASSWORD', /Set your own password/i],
    ['ACCOUNT_EXISTS', /already exists/i],
    ['IMPERSONATION_NOT_ALLOWED', /acting as another user/i],
    ['SOMETHING_ELSE', /Could not accept/i],
  ] as const)('surfaces refusal code %s', async (code, expected) => {
    useAuthStore.getState().applySession(makeFakeJwt('u-ada', 'ada@example.com'), {
      userId: 'u-ada',
      emailOrUserName: 'ada@example.com',
      name: 'Ada Lovelace',
      preferredTheme: 'light',
      mustChangePassword: false,
    });

    server.use(
      http.post('/invitations/preview', () =>
        HttpResponse.json({
          status: 'valid',
          organizationName: 'Northwind Labs',
          roleENUM: RoleENUM.MEMBER,
          email: 'ada@example.com',
          expiresAt: '2027-01-08T00:00:00.000Z',
          hasAccount: true,
        }),
      ),
      http.post('/invitations/accept', () =>
        HttpResponse.json({ code, message: 'raw' }, { status: 422 }),
      ),
    );

    renderInvite('/invite#token=tok-refuse');
    await userEvent.click(await screen.findByRole('button', { name: 'Accept invitation' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(expected);
  });
});
