import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
// The real client: its MutationCache sink is what tells the user about a failure.
import { queryClient } from '@/api/queryClient';
import { UserDetailPage } from './UserDetailPage';

const USER_ID = 'u-jane';
const jane = {
  userId: USER_ID,
  emailOrUserName: 'jane@acme.com',
  name: 'Jane',
  isAccountActive: true,
  createdAt: '2026-04-01T00:00:00Z',
  platformRole: null,
  memberships: [],
  hasOwnPassword: false,
};

const alerts = () => useAlertStore.getState().alerts;

async function renderPage() {
  await useAuthStore.getState().login({ emailOrUserName: 'platform@redbrick.com', password: 'password' });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/admin/users/${USER_ID}`]}>
        <Routes>
          <Route path="/admin/users/:userId" element={<UserDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByRole('heading', { name: 'Jane' });
}

describe('UserDetailPage', () => {
  beforeEach(() => {
    useAuthStore.getState().reset();
    useAlertStore.setState({ alerts: [] });
    queryClient.clear();
    server.use(http.get(`/admin/users/${USER_ID}`, () => HttpResponse.json(jane)));
  });

  it('says once, and why, that the last administrator of an organization cannot be deactivated', async () => {
    server.use(
      http.patch(`/admin/users/${USER_ID}`, () =>
        HttpResponse.json({ code: 'LAST_ADMINISTRATOR', message: 'raw', organizationIds: ['o-1'] }, { status: 409 }),
      ),
    );
    await renderPage();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Account active' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(alerts()).toHaveLength(1));
    expect(alerts()[0]?.title).toMatch(/last active owner or admin/i);
  });

  it.each([
    ['sent', () => HttpResponse.json({ setPasswordLinkSent: true, mailSetUp: true }), 'success', 'Link sent to jane@acme.com'],
    ['not sent', () => HttpResponse.json({ setPasswordLinkSent: false, mailSetUp: true }), 'error', /could not be sent/i],
    ['no email on this server', () => HttpResponse.json({ setPasswordLinkSent: false, mailSetUp: false }), 'error', /email isn't set up on this server/i],
    [
      'not needed',
      () => HttpResponse.json({ code: 'PASSWORD_ALREADY_SET', message: 'raw' }, { status: 409 }),
      'error',
      /already set a password/i,
    ],
    [
      'account closed meanwhile',
      () => HttpResponse.json({ code: 'ACCOUNT_CLOSED', message: 'raw' }, { status: 409 }),
      'error',
      /reactivate the account first/i,
    ],
  ])('sends the link to set a password again: %s', async (_what, answer, variant, title) => {
    server.use(http.post(`/admin/users/${USER_ID}/set-password-link`, answer));
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Send link again' }));
    await waitFor(() => expect(alerts()).toHaveLength(1));
    expect(alerts()[0]).toMatchObject({ variant, title: typeof title === 'string' ? title : expect.stringMatching(title) });
  });

  it('offers no link to a person who has set a password, and says what they can do', async () => {
    server.use(http.get(`/admin/users/${USER_ID}`, () => HttpResponse.json({ ...jane, hasOwnPassword: true })));
    await renderPage();
    expect(screen.getByText(/this person has set a password/i)).toHaveTextContent(/forgot password/i);
    expect(screen.queryByRole('button', { name: 'Send link again' })).not.toBeInTheDocument();
  });

  it('stops offering the link when the person turns out to have set a password meanwhile', async () => {
    await renderPage();
    server.use(
      http.get(`/admin/users/${USER_ID}`, () => HttpResponse.json({ ...jane, hasOwnPassword: true })),
      http.post(`/admin/users/${USER_ID}/set-password-link`, () =>
        HttpResponse.json({ code: 'PASSWORD_ALREADY_SET', message: 'raw' }, { status: 409 }),
      ),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Send link again' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Send link again' })).not.toBeInTheDocument());
  });

  it('offers no link for a deactivated account, where it would not work', async () => {
    server.use(http.get(`/admin/users/${USER_ID}`, () => HttpResponse.json({ ...jane, isAccountActive: false })));
    await renderPage();
    expect(screen.getByRole('button', { name: 'Send link again' })).toBeDisabled();
  });
});
