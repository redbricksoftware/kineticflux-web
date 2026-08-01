import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from '@/auth/authStore';
import { UsageRawEventsPage } from './UsageRawEventsPage';
import type * as TokenSvcUi from '@kineticflux/token-svc-ui';

vi.mock('@kineticflux/token-svc-ui', async (importOriginal) => {
  const actual = await importOriginal<typeof TokenSvcUi>();
  return {
    ...actual,
    OrgBudgetStatus: ({ orgId }: { orgId: string }) => (
      <div data-testid="org-budget-status-stub">orgId={orgId}</div>
    ),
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

  it('does not mount the token-svc-ui panels before auth is ready (FU-2 defense-in-depth gate)', () => {
    useAuthStore.setState({ accessToken: null, isRefreshing: false });
    renderAtOrgRoute();

    expect(screen.queryByTestId('org-budget-status-stub')).toBeNull();
    expect(screen.queryByTestId('org-usage-history-stub')).toBeNull();
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('does not mount the panels while a refresh is in flight, even with a still-valid token', () => {
    useAuthStore.setState({ accessToken: 'stale-but-valid', isRefreshing: true });
    renderAtOrgRoute();

    expect(screen.queryByTestId('org-budget-status-stub')).toBeNull();
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('renders both panels scoped to the route orgId once auth is ready', () => {
    useAuthStore.setState({ accessToken: 'test-token', isRefreshing: false });
    renderAtOrgRoute();

    expect(screen.getByTestId('org-budget-status-stub').textContent).toContain('orgId=org-1');
    expect(screen.getByTestId('org-usage-history-stub').textContent).toContain('orgId=org-1');
  });
});
