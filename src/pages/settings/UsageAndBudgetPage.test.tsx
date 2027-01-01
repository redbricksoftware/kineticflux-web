import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type * as TokenSvcUi from '@redbricksoftware/token-svc-ui';
import { UsageAndBudgetPage } from './UsageAndBudgetPage';

// Mock the entire OrgCostInsightsDashboard so this test stays focused on the page shell.
vi.mock('./OrgCostInsightsDashboard', () => ({
  OrgCostInsightsDashboard: ({ orgId }: { orgId: string }) => (
    <div data-testid="org-cost-insights-dashboard">orgId={orgId}</div>
  ),
}));

// CreditMeter is covered by its own test file; this test stays focused on the
// page shell. CreditPolicyForm is deliberately NOT mocked — the negative
// control below asserts its fields are absent from the real render, which a
// stub would make vacuous.
vi.mock('./CreditMeter', () => ({
  CreditMeter: ({ orgId }: { orgId: string }) => <div data-testid="credit-meter">orgId={orgId}</div>,
}));

vi.mock('@/auth/guards/RequireAuthReady', () => ({
  RequireAuthReady: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('@redbricksoftware/token-svc-ui', async (importOriginal) => {
  const actual = await importOriginal<typeof TokenSvcUi>();
  return {
    ...actual,
    OrgMetersUsageCard: ({ orgId }: { orgId: string }) => (
      <div data-testid="org-meters-usage-card">orgId={orgId}</div>
    ),
    OrgEntitlementsCard: ({ orgId }: { orgId: string }) => (
      <div data-testid="org-entitlements-card">orgId={orgId}</div>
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
  it('renders a single h1 heading for Token usage', () => {
    render(<UsageAndBudgetPage />, { wrapper });
    expect(screen.getByRole('heading', { level: 1, name: 'Token usage' })).toBeInTheDocument();
  });

  it('mounts OrgCostInsightsDashboard with the orgId from the URL', () => {
    render(<UsageAndBudgetPage />, { wrapper });
    expect(screen.getByTestId('org-cost-insights-dashboard').textContent).toContain('orgId=org-1');
  });

  it('mounts CreditMeter', () => {
    render(<UsageAndBudgetPage />, { wrapper });
    expect(screen.getByTestId('credit-meter').textContent).toContain('orgId=org-1');
  });

  it('mounts OrgMetersUsageCard and OrgEntitlementsCard with the orgId from the URL', () => {
    render(<UsageAndBudgetPage />, { wrapper });
    expect(screen.getByTestId('org-meters-usage-card').textContent).toContain('orgId=org-1');
    expect(screen.getByTestId('org-entitlements-card').textContent).toContain('orgId=org-1');
  });

  // FLUX-UX-2 ruling #11: the billing-terms fields moved to the Billing tab
  // (BILLING_MANAGE). This page is ORGANIZATION_READ, so every org member sees
  // it — the six PLATFORM_ADMIN-only terms must not render here at all, not
  // even disabled. Asserting the FIELDS rather than the component means
  // re-mounting CreditPolicyForm under any name still fails this test.
  it('does not render the billing-terms fields', () => {
    render(<UsageAndBudgetPage />, { wrapper });
    for (const label of [
      /billing mode/i,
      /billing period/i,
      /allotment \(credits\)/i,
      /overage cap \(credits\)/i,
      /rollover/i,
      /negotiated overage rate/i,
      /alert thresholds/i,
    ]) {
      expect(screen.queryByLabelText(label)).not.toBeInTheDocument();
    }
    expect(screen.queryByText(/credit policy/i)).not.toBeInTheDocument();
  });
});
