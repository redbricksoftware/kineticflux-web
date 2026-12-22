import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
import { queryClient } from '@/api/queryClient';
import { ACME_ORG_ID } from '@/mocks/fixtures/organizations';
import { MembersTab } from './MembersTab';

const alerts = () => useAlertStore.getState().alerts;
const member = (roleENUM: string) => ({
  roleMembershipId: `m-${roleENUM}`,
  userId: `u-${roleENUM}`,
  user: { userId: `u-${roleENUM}`, emailOrUserName: `${roleENUM}@acme.com`, name: `The ${roleENUM}`, isAccountActive: true },
  roleId: 'r',
  role: { roleId: 'r', roleENUM, name: roleENUM },
  organizationId: ACME_ORG_ID,
  isActive: true,
  createdAt: '2026-04-01T00:00:00Z',
});

/** As svc answers: filtered by role, and one page at a time. */
const membersOf = (roles: string[]) =>
  http.get(`/organizations/${ACME_ORG_ID}/memberships`, ({ request }) => {
    const query = new URL(request.url).searchParams;
    const pageSize = Number(query.get('pageSize') ?? 20);
    const matching = roles.filter((role) => !query.get('role') || role === query.get('role'));
    return HttpResponse.json({ items: matching.slice(0, pageSize).map(member), total: matching.length, page: 1, pageSize });
  });

async function renderAs(email: string, roles: string[]) {
  server.use(membersOf(roles));
  await useAuthStore.getState().login({ emailOrUserName: email, password: 'password' });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <MembersTab orgId={ACME_ORG_ID} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function submit(email: string) {
  await userEvent.click(await screen.findByRole('button', { name: 'Name first owner' }));
  const dialog = within(await screen.findByRole('dialog'));
  await userEvent.type(dialog.getByLabelText('Email of the owner'), email);
  await userEvent.click(dialog.getByRole('button', { name: 'Make owner' }));
}

describe('Naming the first owner (D12)', () => {
  beforeEach(() => {
    useAuthStore.getState().reset();
    useAlertStore.setState({ alerts: [] });
    queryClient.clear();
  });

  it('names an account as the owner of an organization without one', async () => {
    const bodies: unknown[] = [];
    await renderAs('super@redbrick.com', ['VIEWER']);
    server.use(
      http.post(`/organizations/${ACME_ORG_ID}/first-owner`, async ({ request }) => {
        bodies.push(await request.json());
        server.use(membersOf(['OWNER']));
        return HttpResponse.json({}, { status: 201 });
      }),
    );
    await submit('jane@acme.com');
    await waitFor(() => expect(alerts()).toEqual([expect.objectContaining({ variant: 'success', title: 'jane@acme.com is now the owner' })]));
    expect(bodies).toEqual([{ email: 'jane@acme.com' }]);
    await waitFor(() => expect(screen.queryByText(/has no owner or admin yet/i)).not.toBeInTheDocument());
  });

  it.each([
    [422, 'FIRST_OWNER_NO_ACCOUNT', /create the user first/i],
    [422, 'FIRST_OWNER_HAS_STAFF_PASSWORD', /send them a link to set their own password/i],
    [403, 'FIRST_OWNER_IS_STAFF', /platform staff cannot own/i],
    [409, 'FIRST_OWNER_ALREADY_NAMED', /only its own owner or admin can add another/i],
  ])('explains a refusal in the dialog: %i %s', async (status, code, words) => {
    server.use(http.post(`/organizations/${ACME_ORG_ID}/first-owner`, () => HttpResponse.json({ code, message: 'raw' }, { status })));
    await renderAs('super@redbrick.com', []);
    await submit('jane@acme.com');
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent(words);
    expect(alerts()).toEqual([]);
  });

  it.each([
    ['the organization has an owner', 'super@redbrick.com', ['OWNER', 'VIEWER']],
    ['the organization has an admin', 'super@redbrick.com', ['ADMIN', 'VIEWER']],
    ['the owner is not on the first page', 'super@redbrick.com', [...Array.from({ length: 20 }, () => 'VIEWER'), 'OWNER']],
    ['the reader is not SUPER_ADMIN', 'platform@redbrick.com', ['VIEWER']],
  ])('is not offered when %s', async (_why, email, roles) => {
    await renderAs(email, roles);
    await screen.findAllByText('The VIEWER');
    expect(screen.queryByRole('button', { name: 'Name first owner' })).not.toBeInTheDocument();
  });
});
