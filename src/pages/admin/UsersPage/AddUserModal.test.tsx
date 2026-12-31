import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { useAlertStore } from '@/stores/alertStore';
import { queryClient } from '@/api/queryClient';
import { AddUserModal } from './AddUserModal';

const alerts = () => useAlertStore.getState().alerts;

/** Fills in the form and submits it; `answer` is what svc says. */
async function addUser(answer: () => Response, email = 'jane@acme.com') {
  const bodies: unknown[] = [];
  server.use(
    http.post('/admin/users', async ({ request }) => {
      bodies.push(await request.json());
      return answer();
    }),
  );
  const onOpenChange = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <AddUserModal open onOpenChange={onOpenChange} />
    </QueryClientProvider>,
  );
  await userEvent.type(await screen.findByLabelText(/^email/i), email);
  await userEvent.type(screen.getByLabelText('Name'), 'Jane');
  await userEvent.click(screen.getByRole('button', { name: 'Create user' }));
  return { bodies, onOpenChange };
}

const created = (setPasswordLinkSent: boolean, mailSetUp = true) => () => HttpResponse.json({ userId: 'u-1', setPasswordLinkSent, mailSetUp }, { status: 201 });

// D35: staff no longer choose, or know, the password of another person.
describe('AddUserModal', () => {
  beforeEach(() => {
    useAlertStore.setState({ alerts: [] });
    queryClient.clear();
  });

  it('asks for no password, and says that the link was sent', async () => {
    const { bodies, onOpenChange } = await addUser(created(true));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(bodies).toEqual([{ emailOrUserName: 'jane@acme.com', name: 'Jane' }]);
    expect(alerts()).toHaveLength(1);
    expect(alerts()[0]).toMatchObject({ variant: 'success', description: expect.stringMatching(/emailed jane@acme.com a link/i) });
  });

  it('keeps a warning on the screen when the account exists but the email did not go out', async () => {
    await addUser(created(false));
    await waitFor(() => expect(alerts()).toHaveLength(1));
    expect(alerts()[0]).toMatchObject({ variant: 'warning', ttl: null, description: expect.stringMatching(/could not be sent.*send the link again/i) });
  });

  it('says so when the server cannot send email at all', async () => {
    await addUser(created(false, false));
    await waitFor(() => expect(alerts()).toHaveLength(1));
    expect(alerts()[0]).toMatchObject({ variant: 'warning', ttl: null, description: expect.stringMatching(/email isn't set up on this server/i) });
  });

  // The browser does it, because the field is of type email; the trim in the form only repeats it.
  it('leaves out the spaces that came along when the address was pasted', async () => {
    const { bodies } = await addUser(created(true), ' jane@acme.com ');
    await waitFor(() => expect(bodies).toEqual([{ emailOrUserName: 'jane@acme.com', name: 'Jane' }]));
  });

  it('refuses a user name, because no link can reach it', async () => {
    const { bodies } = await addUser(created(true), 'jane');
    expect(await screen.findByText(/enter a valid email address/i)).toBeInTheDocument();
    expect(bodies).toEqual([]);
  });

  it('says once, in the dialog, that the address is in use', async () => {
    const { onOpenChange } = await addUser(() => HttpResponse.json({ message: 'raw' }, { status: 409 }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email already in use');
    expect(alerts()).toEqual([]);
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
