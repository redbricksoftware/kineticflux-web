import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { useAlertStore } from '@/stores/alertStore';
import { queryClient } from '@/api/queryClient';
import { CreateOrgModal } from './CreateOrgModal';

async function create(ownerEmail: string, answer = () => HttpResponse.json({ organizationId: 'o-1' }, { status: 201 })) {
  const bodies: unknown[] = [];
  server.use(
    http.post('/organizations', async ({ request }) => {
      bodies.push(await request.json());
      return answer();
    }),
  );
  const onOpenChange = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <CreateOrgModal open onOpenChange={onOpenChange} />
    </QueryClientProvider>,
  );
  await userEvent.type(await screen.findByLabelText('Name'), 'Acme');
  if (ownerEmail) await userEvent.type(screen.getByLabelText(/email of the first owner/i), ownerEmail);
  await userEvent.click(screen.getByRole('button', { name: 'Create organization' }));
  return { bodies, onOpenChange };
}

describe('CreateOrgModal: first owner (D12)', () => {
  beforeEach(() => {
    useAlertStore.setState({ alerts: [] });
    queryClient.clear();
  });

  it.each([
    ['with a first owner', 'jane@acme.com', { name: 'Acme', firstOwnerEmail: 'jane@acme.com' }],
    ['without one', '', { name: 'Acme' }],
  ])('creates an organization %s', async (_what, email, body) => {
    const { bodies, onOpenChange } = await create(email);
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(bodies).toEqual([body]);
  });

  it('refuses something that is not an email address before any request', async () => {
    const { bodies } = await create('jane');
    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(bodies).toEqual([]);
  });

  it('says once, in the dialog, why the person cannot be the owner', async () => {
    const { onOpenChange } = await create('jane@acme.com', () =>
      HttpResponse.json({ code: 'FIRST_OWNER_NO_ACCOUNT', message: 'raw' }, { status: 422 }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(/no active account has this email address/i);
    expect(useAlertStore.getState().alerts).toEqual([]);
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
