import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route, useSearchParams } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { useAuthStore } from '@/auth/authStore';
import { ACME_ORG_ID } from '@/mocks/fixtures/organizations';
import { OrganizationDetailPage } from '../OrganizationDetailPage';

// Renders the current `tab` search param as text so tests can assert the URL
// updates on a tab click without reaching into the router's internal history.
function TabParamProbe() {
  const [sp] = useSearchParams();
  return <div data-testid="tab-param">{sp.get('tab') ?? '(none)'}</div>;
}

function renderPage(initialEntry: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route
            path="/admin/organizations/:orgId"
            element={
              <>
                <OrganizationDetailPage />
                <TabParamProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function mockCreditRoutes() {
  server.use(
    http.get(`/organizations/${ACME_ORG_ID}/token-svc/credit/balance`, () =>
      HttpResponse.json({
        configured: false,
        canProceed: true,
        blockedBy: null,
        billingMode: 'PREPAID',
        allotmentCredits: '0',
        grantedCredits: '0',
        spentCredits: '0',
        remainingCredits: '0',
        overageCapCredits: null,
        effectiveLimitCredits: '0',
      }),
    ),
    http.get(`/organizations/${ACME_ORG_ID}/token-svc/credit/policy`, () =>
      HttpResponse.json({
        orgId: ACME_ORG_ID,
        billingMode: 'PREPAID',
        billingPeriod: 'MONTHLY',
        allotmentCredits: '0',
        overageCapCredits: null,
        rolloverPercent: 0,
        thresholdPercents: [80, 95],
        negotiatedOverageRateMicroCents: null,
        dailyCutoffCredits: null,
        weeklyCutoffCredits: null,
        dailyWarningCredits: null,
        weeklyWarningCredits: null,
      }),
    ),
  );
}

async function loginPlatformAdmin() {
  await useAuthStore
    .getState()
    .login({ emailOrUserName: 'platform@redbrick.com', password: 'password' });
}

describe('OrganizationDetailPage tab round-trip', () => {
  beforeEach(() => {
    useAuthStore.getState().reset();
    localStorage.clear();
  });

  it('selects the Credits tab from an initial ?tab=credits query param', async () => {
    mockCreditRoutes();
    await loginPlatformAdmin();
    renderPage(`/admin/organizations/${ACME_ORG_ID}?tab=credits`);

    const creditsTab = await screen.findByRole('tab', { name: /credits & billing/i });
    expect(creditsTab).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByTestId('credits-card')).toBeInTheDocument();
  });

  it('updates the ?tab= query param when the user switches to the Credits tab', async () => {
    mockCreditRoutes();
    await loginPlatformAdmin();
    renderPage(`/admin/organizations/${ACME_ORG_ID}`);

    // Default landing tab is 'settings' — no explicit ?tab= yet.
    expect(await screen.findByTestId('tab-param')).toHaveTextContent('(none)');

    fireEvent.click(await screen.findByRole('tab', { name: /credits & billing/i }));

    await waitFor(() => expect(screen.getByTestId('tab-param')).toHaveTextContent('credits'));
    expect(await screen.findByTestId('credits-card')).toBeInTheDocument();
  });
});
