import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { RoleENUM } from '@kineticflux/shared-dto/enums/index';
import { useAuthStore } from '@/auth/authStore';
import { ACME_ORG_ID } from '@/mocks/fixtures/organizations';
import { server } from '@/mocks/server';
import { useAlertStore } from '@/stores/alertStore';
import { MembersTab } from './MembersTab';

const BASE_INVITATIONS = [
  {
    invitationId: 'inv-pending',
    email: 'pending@example.com',
    roleENUM: RoleENUM.MEMBER,
    invitedByUserId: 'user-owner',
    invitedByName: 'Bryce Deneen',
    expiresAt: '2027-01-08T00:00:00.000Z',
    createdAt: '2027-01-01T00:00:00.000Z',
    status: 'pending' as const,
  },
  {
    invitationId: 'inv-expired',
    email: 'expired@example.com',
    roleENUM: RoleENUM.VIEWER,
    invitedByUserId: 'user-owner',
    invitedByName: 'Bryce Deneen',
    expiresAt: '2026-12-20T00:00:00.000Z',
    createdAt: '2026-12-13T00:00:00.000Z',
    status: 'expired' as const,
  },
  {
    invitationId: 'inv-invalid',
    email: 'stale@example.com',
    roleENUM: RoleENUM.OPERATOR,
    invitedByUserId: 'user-old',
    invitedByName: 'Former Admin',
    expiresAt: '2027-01-08T00:00:00.000Z',
    createdAt: '2027-01-01T00:00:00.000Z',
    status: 'invalid' as const,
  },
];

function renderMembers() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <MembersTab orgId={ACME_ORG_ID} invitationMode />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('MembersTab (invitationMode)', () => {
  beforeEach(() => {
    useAuthStore.getState().reset();
    useAlertStore.setState({ alerts: [] });
    localStorage.clear();
  });

  it('lists pending, expired, and invalid invitations and lets an admin resend or withdraw', async () => {
    const calls: string[] = [];
    server.use(
      http.get(`/organizations/${ACME_ORG_ID}/invitations`, () =>
        HttpResponse.json({
          items: BASE_INVITATIONS,
          mailSetUp: true,
          grantableRoles: [RoleENUM.VIEWER, RoleENUM.MEMBER, RoleENUM.OPERATOR, RoleENUM.ADMIN],
        }),
      ),
      http.post(`/organizations/${ACME_ORG_ID}/invitations/:id/resend`, ({ params }) => {
        calls.push(`resend:${String(params.id)}`);
        return HttpResponse.json({
          ...BASE_INVITATIONS[0],
          invitationId: String(params.id),
          mailSetUp: true,
          invitationSent: true,
        });
      }),
      http.delete(`/organizations/${ACME_ORG_ID}/invitations/:id`, ({ params }) => {
        calls.push(`delete:${String(params.id)}`);
        return new HttpResponse(null, { status: 204 });
      }),
    );

    await useAuthStore
      .getState()
      .login({ emailOrUserName: 'platform@redbrick.com', password: 'password' });

    renderMembers();

    await screen.findByText('pending@example.com');
    expect(screen.getByText('Pending')).toBeInTheDocument();
    expect(screen.getByText('expired@example.com')).toBeInTheDocument();
    expect(screen.getByText('Expired')).toBeInTheDocument();
    expect(screen.getByText('stale@example.com')).toBeInTheDocument();
    expect(screen.getByText('No longer valid')).toBeInTheDocument();

    const pendingRow = screen.getByText('pending@example.com').closest('tr')!;
    await userEvent.click(within(pendingRow).getByRole('button', { name: 'Send again' }));
    await waitFor(() => expect(calls).toContain('resend:inv-pending'));
    expect(useAlertStore.getState().alerts[0]?.title).toBe('Invitation sent again.');

    await userEvent.click(within(pendingRow).getByRole('button', { name: 'Withdraw' }));
    const confirm = within(await screen.findByRole('dialog'));
    await userEvent.click(confirm.getByRole('button', { name: 'Withdraw invitation' }));
    await waitFor(() => expect(calls).toContain('delete:inv-pending'));

    const expiredRow = screen.getByText('expired@example.com').closest('tr')!;
    expect(within(expiredRow).getByRole('button', { name: 'Remove' })).toBeInTheDocument();
  });

  it('offers only server grantableRoles with plain-language descriptions and no raw enum codes', async () => {
    let submitted: unknown = null;
    server.use(
      http.get(`/organizations/${ACME_ORG_ID}/invitations`, () =>
        HttpResponse.json({
          items: [],
          mailSetUp: true,
          grantableRoles: [RoleENUM.OPERATOR, RoleENUM.VIEWER, RoleENUM.MEMBER],
        }),
      ),
      http.post(`/organizations/${ACME_ORG_ID}/invitations`, async ({ request }) => {
        submitted = await request.json();
        return HttpResponse.json({
          invitationId: 'inv-new',
          email: 'new@example.com',
          roleENUM: RoleENUM.OPERATOR,
          invitedByUserId: 'user-owner',
          invitedByName: 'Bryce Deneen',
          expiresAt: '2027-01-08T00:00:00.000Z',
          createdAt: '2027-01-01T00:00:00.000Z',
          status: 'pending',
          mailSetUp: true,
          invitationSent: true,
        });
      }),
    );

    await useAuthStore
      .getState()
      .login({ emailOrUserName: 'platform@redbrick.com', password: 'password' });

    renderMembers();

    const inviteButton = await screen.findByRole('button', { name: 'Invite member' });
    await waitFor(() => expect(inviteButton).toBeEnabled());
    await userEvent.click(inviteButton);

    const dialog = within(await screen.findByRole('dialog'));
    const roleSelect = dialog.getByLabelText('Role');
    const optionValues = within(roleSelect)
      .getAllByRole('option')
      .map((opt) => (opt as HTMLOptionElement).value);
    expect(optionValues).toEqual([RoleENUM.VIEWER, RoleENUM.MEMBER, RoleENUM.OPERATOR]);
    expect(roleSelect).toHaveValue(RoleENUM.MEMBER);
    expect(optionValues).not.toContain(RoleENUM.ADMIN);
    expect(optionValues).not.toContain(RoleENUM.OWNER);

    // No raw uppercase enum codes visible in dialog text
    expect(dialog.queryByText(/\b(VIEWER|MEMBER|OPERATOR|ADMIN|OWNER)\b/)).not.toBeInTheDocument();

    await userEvent.selectOptions(roleSelect, RoleENUM.OPERATOR);
    expect(
      dialog.getByText(/Can start, stop and follow runs/i),
    ).toBeInTheDocument();

    // Invalid email blocked client-side
    await userEvent.type(dialog.getByLabelText('Email address'), 'not-an-email');
    await userEvent.click(dialog.getByRole('button', { name: 'Send invitation' }));
    expect(await dialog.findByRole('alert')).toHaveTextContent(/valid email/i);
    expect(submitted).toBeNull();

    await userEvent.clear(dialog.getByLabelText('Email address'));
    await userEvent.type(dialog.getByLabelText('Email address'), 'new@example.com');
    await userEvent.click(dialog.getByRole('button', { name: 'Send invitation' }));

    await waitFor(() =>
      expect(submitted).toEqual({ email: 'new@example.com', roleENUM: RoleENUM.OPERATOR }),
    );
  });

  it('disables invite and resend with a visible reason when mail is not set up', async () => {
    server.use(
      http.get(`/organizations/${ACME_ORG_ID}/invitations`, () =>
        HttpResponse.json({
          items: [BASE_INVITATIONS[0]],
          mailSetUp: false,
          grantableRoles: [RoleENUM.VIEWER, RoleENUM.MEMBER],
        }),
      ),
    );

    await useAuthStore
      .getState()
      .login({ emailOrUserName: 'platform@redbrick.com', password: 'password' });

    renderMembers();

    await screen.findByText('pending@example.com');
    expect(screen.getByRole('button', { name: 'Invite member' })).toBeDisabled();
    expect(
      screen.getByText(/Email delivery is not configured on this server/i),
    ).toBeInTheDocument();

    const row = screen.getByText('pending@example.com').closest('tr')!;
    expect(within(row).getByRole('button', { name: 'Send again' })).toBeDisabled();
  });

  it('warns and offers Send again when the invitation was saved but email failed', async () => {
    let resent = false;
    server.use(
      http.get(`/organizations/${ACME_ORG_ID}/invitations`, () =>
        HttpResponse.json({
          items: [],
          mailSetUp: true,
          grantableRoles: [RoleENUM.VIEWER, RoleENUM.MEMBER],
        }),
      ),
      http.post(`/organizations/${ACME_ORG_ID}/invitations`, () =>
        HttpResponse.json({
          ...BASE_INVITATIONS[0],
          invitationId: 'inv-unsent',
          email: 'retry@example.com',
          mailSetUp: true,
          invitationSent: false,
        }),
      ),
      http.post(`/organizations/${ACME_ORG_ID}/invitations/inv-unsent/resend`, () => {
        resent = true;
        return HttpResponse.json({
          ...BASE_INVITATIONS[0],
          invitationId: 'inv-unsent',
          email: 'retry@example.com',
          mailSetUp: true,
          invitationSent: true,
        });
      }),
    );

    await useAuthStore
      .getState()
      .login({ emailOrUserName: 'platform@redbrick.com', password: 'password' });

    renderMembers();

    const inviteButton = await screen.findByRole('button', { name: 'Invite member' });
    await waitFor(() => expect(inviteButton).toBeEnabled());
    await userEvent.click(inviteButton);

    const dialog = within(await screen.findByRole('dialog'));
    await userEvent.type(dialog.getByLabelText('Email address'), 'retry@example.com');
    await userEvent.click(dialog.getByRole('button', { name: 'Send invitation' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/email could not be sent/i);
    await userEvent.click(within(alert).getByRole('button', { name: 'Send again' }));
    await waitFor(() => expect(resent).toBe(true));
    await waitFor(() =>
      expect(screen.queryByText(/email could not be sent/i)).not.toBeInTheDocument(),
    );
  });

  it('restricts Change role choices to server grantableRoles with description', async () => {
    server.use(
      http.get(`/organizations/${ACME_ORG_ID}/invitations`, () =>
        HttpResponse.json({
          items: [],
          mailSetUp: true,
          grantableRoles: [RoleENUM.VIEWER, RoleENUM.MEMBER],
        }),
      ),
    );

    await useAuthStore
      .getState()
      .login({ emailOrUserName: 'platform@redbrick.com', password: 'password' });

    renderMembers();
    await screen.findByText('Bryce Deneen');
    await userEvent.click(screen.getAllByRole('button', { name: 'Member actions' })[0]!);
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Change role' }));

    const dialog = within(await screen.findByRole('dialog'));
    const roleSelect = dialog.getByLabelText('Role');
    const optionValues = within(roleSelect)
      .getAllByRole('option')
      .map((opt) => (opt as HTMLOptionElement).value);
    expect(optionValues).toEqual([RoleENUM.VIEWER, RoleENUM.MEMBER]);
    expect(
      dialog.getByText(/Can build, publish, run and delete flows/i),
    ).toBeInTheDocument();
  });
});
