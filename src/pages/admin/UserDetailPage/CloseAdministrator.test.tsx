import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
import { queryClient } from '@/api/queryClient';
import { UserDetailPage } from './UserDetailPage';

const jane = { userId: 'u-jane', emailOrUserName: 'jane@acme.com', name: 'Jane', isAccountActive: true, createdAt: '2026-04-01T00:00:00Z', platformRole: null, memberships: [], hasOwnPassword: true };
const O1 = '0a1b2c3d-1111-4111-8111-000000000001';
const O2 = '0a1b2c3d-1111-4111-8111-000000000002';
const NAMES: Record<string, string> = { [O1]: 'Acme', [O2]: 'Globex' };
const REASON = 'Left the company in anger';
const CLOSE = '/admin/users/u-jane/close-administrator';

const alerts = () => useAlertStore.getState().alerts;
const refusal = (code: string, organizationIds?: string[], status = 409) => () => HttpResponse.json({ code, message: 'raw', organizationIds }, { status });

/** As far as the refusal of the usual way. */
async function deactivate(as = 'super@redbrick.com', organizationIds = [O1]) {
  server.use(
    http.get('/admin/users/u-jane', () => HttpResponse.json(jane)),
    http.patch('/admin/users/u-jane', refusal('LAST_OWNER', organizationIds)),
    http.get('/organizations/:orgId', ({ params }) => HttpResponse.json({ organizationId: params.orgId, name: NAMES[String(params.orgId)] })),
  );
  await useAuthStore.getState().login({ emailOrUserName: as, password: 'password' });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/admin/users/u-jane']}>
        <Routes>
          <Route path="/admin/users/:userId" element={<UserDetailPage />} />
        </Routes>
        <Link to="/admin/users/u-kim">Kim</Link>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await userEvent.click(await screen.findByRole('checkbox', { name: 'Account active' }));
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(alerts()[0]?.title).toMatch(/last active owner of an organization/i));
}

async function openDialog(organizationIds?: string[]) {
  await deactivate(undefined, organizationIds);
  await userEvent.click(screen.getByRole('button', { name: 'Close and name a new owner' }));
  return within(await screen.findByRole('dialog'));
}

type Dialog = Awaited<ReturnType<typeof openDialog>>;
const ownerOf = (dialog: Dialog, name: string) => dialog.findByRole('textbox', { name: `Email of the new owner of ${name}` });
const submit = (dialog: Dialog) => userEvent.click(dialog.getByRole('button', { name: 'Close account' }));

async function fill(dialog: Dialog) {
  await userEvent.type(await ownerOf(dialog, 'Acme'), ' bob@acme.com ');
  await userEvent.type(dialog.getByRole('textbox', { name: 'Reason' }), REASON);
}

describe('Closing the account of the last administrator of an organization (D43)', () => {
  beforeEach(() => {
    useAuthStore.getState().reset();
    useAlertStore.setState({ alerts: [] });
    queryClient.clear();
  });

  it('closes it and names a new owner', async () => {
    const bodies: unknown[] = [];
    const dialog = await openDialog();
    server.use(
      http.post(CLOSE, async ({ request }) => {
        bodies.push(await request.json());
        server.use(http.get('/admin/users/u-jane', () => HttpResponse.json({ ...jane, isAccountActive: false })));
        return HttpResponse.json({ userId: 'u-jane', told: 3, notTold: 0 });
      }),
    );
    await fill(dialog);
    await submit(dialog);
    await waitFor(() => expect(alerts().at(-1)).toMatchObject({ variant: 'success', title: 'The account of Jane is closed', description: 'Told by email: 3' }));
    expect(bodies).toEqual([{ reason: REASON, newOwners: [{ organizationId: O1, email: 'bob@acme.com' }] }]);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Close and name a new owner' })).not.toBeInTheDocument());
  });

  it('lists what goes on working without the account, and where to end it', async () => {
    const dialog = await openDialog();
    server.use(
      http.post(CLOSE, () => {
        server.use(http.get('/admin/users/u-jane', () => HttpResponse.json({ ...jane, isAccountActive: false })));
        return HttpResponse.json({
          userId: 'u-jane',
          told: 1,
          notTold: 0,
          machineAccess: [
            { organizationId: O2, kind: 'MCP_CLIENT', id: 'c-1', name: 'Nightly client' },
            { organizationId: O1, kind: 'AGENT', id: 'a-1', name: 'Berlin' },
          ],
        });
      }),
    );
    await fill(dialog);
    await submit(dialog);
    const left = within(await screen.findByRole('dialog', { name: 'The account of Jane is closed' }));
    expect(left.getByRole('status')).toHaveTextContent(/nothing of this was switched off/i);
    const [client, agent] = left.getAllByRole('listitem');
    expect(client).toHaveTextContent('Nightly client');
    await waitFor(() => expect(client).toHaveTextContent('Globex'));
    expect(within(client!).getByRole('link', { name: /MCP client made by this person/ })).toHaveAttribute('href', `/organizations/${O2}/settings/mcp-servers`);
    // Who made an agent is not known.
    expect(within(agent!).getByRole('link', { name: /check whether this person set it up/i })).toHaveAttribute('href', `/organizations/${O1}/settings/agents`);
    await userEvent.click(left.getAllByRole('button', { name: 'Close' }).at(-1)!);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('says until dismissed that members could not be told', async () => {
    const dialog = await openDialog();
    server.use(http.post(CLOSE, () => HttpResponse.json({ userId: 'u-jane', told: 1, notTold: 2 })));
    await fill(dialog);
    await submit(dialog);
    await waitFor(() => expect(alerts().at(-1)).toMatchObject({ variant: 'warning', ttl: null, description: expect.stringMatching(/could not be told by email: 2/) }));
  });

  it('asks for an owner of each organization, and for a reason, before it sends anything', async () => {
    let sent = false;
    const dialog = await openDialog([O1, O2]);
    server.use(http.post(CLOSE, () => { sent = true; return HttpResponse.json({}); }));
    await userEvent.type(await ownerOf(dialog, 'Acme'), 'bob');
    await userEvent.type(dialog.getByRole('textbox', { name: 'Reason' }), 'gone      ');
    await submit(dialog);
    await waitFor(() => expect(dialog.getByRole('textbox', { name: 'Email of the new owner of Acme' })).toHaveAccessibleDescription(/Enter a valid email address/));
    expect(await ownerOf(dialog, 'Globex')).toHaveAccessibleDescription(/required/i);
    expect(dialog.getByRole('textbox', { name: 'Reason' })).toHaveAccessibleDescription(/at least 10 characters/);
    expect(sent).toBe(false);
  });

  it('adds an organization that svc names too, and keeps what was typed', async () => {
    const dialog = await openDialog();
    server.use(http.post(CLOSE, refusal('LAST_ADMINISTRATOR', [O2])));
    await fill(dialog);
    await submit(dialog);
    expect(await ownerOf(dialog, 'Globex')).toHaveValue('');
    expect(await ownerOf(dialog, 'Acme')).toHaveValue(' bob@acme.com '.trim());
    expect(dialog.getByRole('textbox', { name: 'Reason' })).toHaveValue(REASON);
    expect(dialog.getByRole('alert')).toHaveTextContent(/another organization too/);
  });

  it('takes off the list what has somebody else by now, and then sends the rest', async () => {
    const bodies: Array<{ newOwners: unknown }> = [];
    const dialog = await openDialog([O1, O2]);
    server.use(http.post(CLOSE, refusal('ADMINISTRATOR_NOT_LOST', [O2])));
    await fill(dialog);
    await userEvent.type(await ownerOf(dialog, 'Globex'), 'eve@globex.com');
    await submit(dialog);
    expect(await dialog.findByRole('alert')).toHaveTextContent(/taken off the list/);
    expect(dialog.queryByRole('textbox', { name: /Globex/ })).not.toBeInTheDocument();
    server.use(http.post(CLOSE, async ({ request }) => { bodies.push((await request.json()) as never); return HttpResponse.json({ userId: 'u-jane', told: 1, notTold: 0 }); }));
    await submit(dialog);
    await waitFor(() => expect(bodies.map((b) => b.newOwners)).toEqual([[{ organizationId: O1, email: 'bob@acme.com' }]]));
  });

  it('sends to the usual way when no organization needs it any more', async () => {
    const dialog = await openDialog();
    server.use(http.post(CLOSE, refusal('ADMINISTRATOR_NOT_LOST', [O1])));
    await fill(dialog);
    await submit(dialog);
    expect(await dialog.findByRole('alert')).toHaveTextContent(/in the usual way/);
    expect(dialog.getByRole('button', { name: 'Close account' })).toBeDisabled();
  });

  it.each([
    [422, 'FIRST_OWNER_NO_ACCOUNT', /create the user first/i],
    [422, 'FIRST_OWNER_HAS_STAFF_PASSWORD', /send them a link to set their own password/i],
    [403, 'FIRST_OWNER_IS_STAFF', /platform staff cannot own/i],
    [409, 'LAST_SUPER_ADMIN', /last active super admin/i],
  ])('explains a refusal in the dialog only: %i %s', async (status, code, words) => {
    const dialog = await openDialog();
    const before = alerts().length;
    server.use(http.post(CLOSE, refusal(code, undefined, status)));
    await fill(dialog);
    await submit(dialog);
    expect(await dialog.findByRole('alert')).toHaveTextContent(words);
    expect(alerts()).toHaveLength(before);
  });

  it('marks the email that was refused when svc names its organization, and sends again once it is changed', async () => {
    const emails: string[][] = [];
    const dialog = await openDialog([O1, O2]);
    server.use(http.post(CLOSE, () => HttpResponse.json({ code: 'FIRST_OWNER_NO_ACCOUNT', message: 'raw', organizationId: O2 }, { status: 422 })));
    await fill(dialog);
    const globex = await ownerOf(dialog, 'Globex');
    await userEvent.type(globex, 'eve@globex.com');
    await submit(dialog);
    await waitFor(() => expect(globex).toHaveAccessibleDescription(/create the user first/i));
    expect(globex).toHaveFocus();
    expect(globex).toBeInvalid();
    expect(await ownerOf(dialog, 'Acme')).not.toHaveAccessibleDescription(/create the user first/i);
    expect(dialog.queryByRole('alert')).not.toBeInTheDocument();
    server.use(http.post(CLOSE, async ({ request }) => {
      emails.push(((await request.json()) as { newOwners: Array<{ email: string }> }).newOwners.map((o) => o.email));
      return HttpResponse.json({ userId: 'u-jane', told: 1, notTold: 0 });
    }));
    await userEvent.type(globex, 'x');
    await submit(dialog);
    await waitFor(() => expect(emails).toEqual([['bob@acme.com', 'eve@globex.comx']]));
  });

  it.each([true, false])('looks what happened when no answer came: done after all is %s', async (done) => {
    const dialog = await openDialog();
    server.use(
      http.post(CLOSE, () => {
        server.use(http.get('/admin/users/u-jane', () => HttpResponse.json({ ...jane, isAccountActive: !done })));
        return HttpResponse.error();
      }),
    );
    await fill(dialog);
    await submit(dialog);
    if (done) expect(await screen.findByText(/^The account is closed now\. Also check the agents and MCP clients/)).toBeInTheDocument();
    else {
      expect(await dialog.findByRole('alert')).toHaveTextContent(/may have been closed all the same/);
      expect(await ownerOf(dialog, 'Acme')).toHaveValue('bob@acme.com');
    }
  });

  // svc's error filter puts [id] where an id was.
  it('says so, and offers nothing, when the ids of the organizations cannot be read', async () => {
    await deactivate(undefined, ['[id]']);
    expect(await screen.findByText(/did not say which organizations/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close and name a new owner' })).not.toBeInTheDocument();
  });

  it.each(['LAST_ADMINISTRATOR', 'ADMINISTRATOR_NOT_LOST'])('says so in the dialog, and sends no more, when those of a later %s cannot be read', async (code) => {
    const dialog = await openDialog();
    server.use(http.post(CLOSE, refusal(code, [O2, '[id]'])));
    await fill(dialog);
    await submit(dialog);
    expect(await dialog.findByRole('alert')).toHaveTextContent(/did not say which organizations/);
    expect(dialog.getByRole('button', { name: 'Close account' })).toBeDisabled();
  });

  it('cannot be closed or sent twice before the answer, so that a refusal is seen (web-925-01)', async () => {
    let answer!: () => void;
    let sent = 0;
    const dialog = await openDialog();
    server.use(
      http.post(CLOSE, async () => {
        sent += 1;
        await new Promise<void>((resolve) => { answer = resolve; });
        return refusal('LAST_SUPER_ADMIN')();
      }),
    );
    await fill(dialog);
    await submit(dialog);
    const sending = await dialog.findByRole('button', { name: 'Closing…' });
    expect(sending).toBeDisabled();
    await waitFor(() => expect(sent).toBe(1));
    await userEvent.keyboard('{Escape}');
    answer();
    expect(await dialog.findByRole('alert')).toHaveTextContent(/last active super admin/i);
    expect(sent).toBe(1);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('is offered for the person that svc refused, not for the next one that is opened (web-925-03)', async () => {
    await deactivate();
    expect(screen.getByRole('button', { name: 'Close and name a new owner' })).toBeInTheDocument();
    server.use(http.get('/admin/users/u-kim', () => HttpResponse.json({ ...jane, userId: 'u-kim', name: 'Kim' })));
    await userEvent.click(screen.getByRole('link', { name: 'Kim' }));
    expect(await screen.findByRole('heading', { name: 'Kim' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close and name a new owner' })).not.toBeInTheDocument();
  });

  it('is not offered to a platform admin, whom svc would refuse', async () => {
    await deactivate('platform@redbrick.com');
    expect(screen.queryByRole('button', { name: 'Close and name a new owner' })).not.toBeInTheDocument();
  });
});
