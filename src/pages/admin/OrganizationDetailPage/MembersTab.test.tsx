import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { useAuthStore } from '@/auth/authStore';
import { ACME_ORG_ID } from '@/mocks/fixtures/organizations';
import { MembersTab } from './MembersTab';

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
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
});
