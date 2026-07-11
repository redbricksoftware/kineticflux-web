import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { UsageAndBudgetPage } from './UsageAndBudgetPage';

// Mock the entire OrgCostInsightsDashboard so this test stays focused on the page shell.
vi.mock('./OrgCostInsightsDashboard', () => ({
  OrgCostInsightsDashboard: ({ orgId }: { orgId: string }) => (
    <div data-testid="org-cost-insights-dashboard">orgId={orgId}</div>
  ),
}));

// Mock OrgBudgetSettingsForm (rendered conditionally for budget-manage permission).
vi.mock('./OrgBudgetSettingsForm', () => ({
  OrgBudgetSettingsForm: ({ orgId }: { orgId: string }) => (
    <div data-testid="org-budget-settings-form">orgId={orgId}</div>
  ),
}));

// Mock CreditMeter and CreditPolicyForm — covered by their own test files;
// this test stays focused on the page shell.
vi.mock('./CreditMeter', () => ({
  CreditMeter: ({ orgId }: { orgId: string }) => <div data-testid="credit-meter">orgId={orgId}</div>,
}));
vi.mock('./CreditPolicyForm', () => ({
  CreditPolicyForm: ({ orgId }: { orgId: string }) => <div data-testid="credit-policy-form">orgId={orgId}</div>,
}));

// Mock auth store — hasPermission returns false so the budget form is hidden.
vi.mock('@/auth/authStore', () => ({
  useAuthStore: (selector: (s: { hasPermission: () => boolean }) => unknown) =>
    selector({ hasPermission: () => false }),
}));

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
  it('mounts OrgCostInsightsDashboard with the orgId from the URL', () => {
    render(<UsageAndBudgetPage />, { wrapper });
    expect(screen.getByTestId('org-cost-insights-dashboard').textContent).toContain('orgId=org-1');
  });

  it('mounts CreditMeter and CreditPolicyForm above the legacy budget form', () => {
    render(<UsageAndBudgetPage />, { wrapper });
    expect(screen.getByTestId('credit-meter').textContent).toContain('orgId=org-1');
    expect(screen.getByTestId('credit-policy-form').textContent).toContain('orgId=org-1');
  });

  it('does not render OrgBudgetSettingsForm when user lacks ORG_BUDGET_MANAGE', () => {
    render(<UsageAndBudgetPage />, { wrapper });
    expect(screen.queryByTestId('org-budget-settings-form')).not.toBeInTheDocument();
  });
});
