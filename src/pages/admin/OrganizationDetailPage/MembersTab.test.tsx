import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { useAuthStore } from '@/auth/authStore';
import { ACME_ORG_ID } from '@/mocks/fixtures/organizations';
import { server } from '@/mocks/server';
import { useAlertStore } from '@/stores/alertStore';
import { queryClient as appQueryClient } from '@/api/queryClient';
import { MembersTab } from './MembersTab';

function renderWithProviders(
  ui: React.ReactElement,
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('MembersTab', () => {
  beforeEach(() => {
    useAuthStore.getState().reset();
    localStorage.clear();
  });

  it('renders memberships from MSW for the given org', async () => {
    // Log in as platform admin so we can read the memberships list.
    await useAuthStore
      .getState()
      .login({ emailOrUserName: 'platform@redbrick.com', password: 'password' });

    renderWithProviders(<MembersTab orgId={ACME_ORG_ID} />);

    // Acme fixtures: Bryce Deneen, Alice Engineer, Diana Operator.
    await waitFor(() => {
      expect(screen.getByText('Bryce Deneen')).toBeInTheDocument();
    });
    expect(screen.getByText('Alice Engineer')).toBeInTheDocument();
    expect(screen.getByText('Diana Operator')).toBeInTheDocument();
  });

  it('shows the Add member button for users with MEMBERSHIP_MANAGE', async () => {
    await useAuthStore
      .getState()
      .login({ emailOrUserName: 'platform@redbrick.com', password: 'password' });

    renderWithProviders(<MembersTab orgId={ACME_ORG_ID} />);
    expect(screen.getByRole('button', { name: /add member/i })).toBeInTheDocument();
  });

  // D34. With the app's own query client, whose sink shows the message.
  it.each(['Deactivate', 'Remove', 'Change role'])('explains once why the last administrator stays: %s', async (action) => {
    const refuse = () => HttpResponse.json({ code: 'LAST_ADMINISTRATOR', message: 'raw', organizationIds: [ACME_ORG_ID] }, { status: 409 });
    server.use(
      http.patch(`/organizations/${ACME_ORG_ID}/memberships/:id`, refuse),
      http.delete(`/organizations/${ACME_ORG_ID}/memberships/:id`, refuse),
    );
    useAlertStore.setState({ alerts: [] });
    appQueryClient.clear();
    await useAuthStore.getState().login({ emailOrUserName: 'platform@redbrick.com', password: 'password' });
    renderWithProviders(<MembersTab orgId={ACME_ORG_ID} />, appQueryClient);

    await screen.findByText('Bryce Deneen');
    await userEvent.click(screen.getAllByRole('button', { name: 'Member actions' })[0]!);
    await userEvent.click(await screen.findByRole('menuitem', { name: action }));
    if (action === 'Remove') await userEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    if (action === 'Change role') {
      const dialog = within(await screen.findByRole('dialog'));
      await userEvent.selectOptions(dialog.getByLabelText('Role'), 'VIEWER');
      await userEvent.click(dialog.getByRole('button', { name: 'Save' }));
    }

    await waitFor(() => expect(useAlertStore.getState().alerts).toHaveLength(1));
    expect(useAlertStore.getState().alerts[0]?.title).toMatch(/last active owner or admin/i);
  });
});
