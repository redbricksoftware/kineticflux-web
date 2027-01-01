import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from '@/auth/authStore';
import { UsageRawEventsPage } from './UsageRawEventsPage';
import type * as TokenSvcUi from '@redbricksoftware/token-svc-ui';

vi.mock('@redbricksoftware/token-svc-ui', async (importOriginal) => {
  const actual = await importOriginal<typeof TokenSvcUi>();
  return {
    ...actual,
    OrgUsageHistory: ({ orgId }: { orgId: string }) => (
      <div data-testid="org-usage-history-stub">orgId={orgId}</div>
    ),
  };
});

function renderAtOrgRoute() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/organizations/org-1/settings/usage/raw']}>
        <Routes>
          <Route path="/organizations/:orgId/settings/usage/raw" element={<UsageRawEventsPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('UsageRawEventsPage', () => {
  beforeEach(() => {
    useAuthStore.setState({ accessToken: null, isRefreshing: false });
  });

  it('does not mount the token-svc-ui panel before auth is ready (FU-2 defense-in-depth gate)', () => {
    useAuthStore.setState({ accessToken: null, isRefreshing: false });
    renderAtOrgRoute();

    expect(screen.queryByTestId('org-usage-history-stub')).toBeNull();
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('does not mount the panel while a refresh is in flight, even with a still-valid token', () => {
    useAuthStore.setState({ accessToken: 'stale-but-valid', isRefreshing: true });
    renderAtOrgRoute();

    expect(screen.queryByTestId('org-usage-history-stub')).toBeNull();
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('renders the usage history scoped to the route orgId once auth is ready', () => {
    useAuthStore.setState({ accessToken: 'test-token', isRefreshing: false });
    renderAtOrgRoute();

    expect(screen.getByRole('heading', { level: 1, name: 'Raw usage events' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /back to token usage/i })).toHaveAttribute(
      'href',
      '/organizations/org-1/settings/usage',
    );
    expect(screen.getByTestId('org-usage-history-stub').textContent).toContain('orgId=org-1');
  });

  // FLUX-UX-1 C3 negative control: the cents balance card is GONE, not merely
  // unasserted. Without this, dropping the assertions above would look like a
  // passing test while the panel quietly stayed mounted.
  it('no longer renders the retired cents budget-status card', () => {
    useAuthStore.setState({ accessToken: 'test-token', isRefreshing: false });
    renderAtOrgRoute();

    expect(screen.queryByTestId('org-budget-status-stub')).toBeNull();
  });
});
