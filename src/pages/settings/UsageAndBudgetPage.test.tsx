import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { UsageAndBudgetPage } from './UsageAndBudgetPage';

vi.mock('@kineticflux/token-svc-ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@kineticflux/token-svc-ui')>();
  return {
    ...actual,
    OrgBudgetStatus: ({ orgId, variant }: { orgId: string; variant?: string }) => (
      <div data-testid="org-budget-status">orgId={orgId}|variant={variant}</div>
    ),
    OrgUsageHistory: ({ orgId }: { orgId: string }) => (
      <div data-testid="org-usage-history">orgId={orgId}</div>
    ),
  };
});

function wrapper({ children }: { children: React.ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/organizations/org-1/settings/usage']}>
        <Routes>
          <Route path="/organizations/:orgId/settings/usage" element={children} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('UsageAndBudgetPage', () => {
  it('mounts OrgBudgetStatus and OrgUsageHistory with the orgId from the URL', () => {
    render(<UsageAndBudgetPage />, { wrapper });
    expect(screen.getByTestId('org-budget-status').textContent).toContain('orgId=org-1');
    expect(screen.getByTestId('org-budget-status').textContent).toContain('variant=card');
    expect(screen.getByTestId('org-usage-history').textContent).toContain('orgId=org-1');
  });
});
