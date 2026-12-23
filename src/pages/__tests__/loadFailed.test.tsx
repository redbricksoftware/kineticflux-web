import type { ReactElement } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { useAuthStore } from '@/auth/authStore';
import { server } from '@/mocks/server';
import { CommunityReviewPage } from '@/pages/admin/CommunityReviewPage/CommunityReviewPage';
import { ComponentAIMetadataPage } from '@/pages/admin/ComponentAIMetadataPage/ComponentAIMetadataPage';
import { ConsentNoticesPage } from '@/pages/admin/ConsentNoticesPage/ConsentNoticesPage';
import { PegPanel } from '@/pages/admin/FluxPricingPage/PegPanel';
import { FluxReconDashboard } from '@/pages/admin/FluxReconDashboard';
import { OrganizationDetailPage } from '@/pages/admin/OrganizationDetailPage/OrganizationDetailPage';
import { OrganizationsPage } from '@/pages/admin/OrganizationsPage/OrganizationsPage';
import { AdminQuoteDetailPage } from '@/pages/admin/quotes/AdminQuoteDetailPage';
import { AdminQuotesListPage } from '@/pages/admin/quotes/AdminQuotesListPage';
import { RateCardPage } from '@/pages/admin/RateCardPage';
import { ProServiceQuoteSettingsPage } from '@/pages/admin/settings/ProServiceQuoteSettingsPage';
import { TemplatesAdminPage } from '@/pages/admin/TemplatesAdminPage/TemplatesAdminPage';
import { UserDetailPage } from '@/pages/admin/UserDetailPage/UserDetailPage';
import { UsersPage } from '@/pages/admin/UsersPage/UsersPage';
import { FlowReadOnlyPage } from '@/pages/platform/FlowReadOnlyPage/FlowReadOnlyPage';
import { PlatformRunDetailPage } from '@/pages/platform/PlatformRunDetailPage/PlatformRunDetailPage';
import { QuoteDetailPage } from '@/pages/quotes/QuoteDetailPage';
import { QuotesListPage } from '@/pages/quotes/QuotesListPage';
import { ConnectedAppsPage } from '@/pages/settings/ConnectedAppsPage/ConnectedAppsPage';
import { McpServerDetail } from '@/pages/settings/McpServersPage/McpServerDetail';
import { McpServersPage } from '@/pages/settings/McpServersPage/McpServersPage';

const PAGES: Record<string, ReactElement> = {
  UsersPage: <UsersPage />, UserDetailPage: <UserDetailPage />, OrganizationsPage: <OrganizationsPage />,
  OrganizationDetailPage: <OrganizationDetailPage />, ComponentAIMetadataPage: <ComponentAIMetadataPage />,
  TemplatesAdminPage: <TemplatesAdminPage />, CommunityReviewPage: <CommunityReviewPage />, ConsentNoticesPage: <ConsentNoticesPage />,
  PegPanel: <PegPanel />, FluxReconDashboard: <FluxReconDashboard />, RateCardPage: <RateCardPage />,
  AdminQuotesListPage: <AdminQuotesListPage />, AdminQuoteDetailPage: <AdminQuoteDetailPage />, FlowReadOnlyPage: <FlowReadOnlyPage />,
  PlatformRunDetailPage: <PlatformRunDetailPage />, QuotesListPage: <QuotesListPage />, QuoteDetailPage: <QuoteDetailPage />,
  ConnectedAppsPage: <ConnectedAppsPage />, McpServerDetail: <McpServerDetail />,
};

function show(page: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/x/o-1/i-1/u-1/f-1/r-1']}>
        {/* Each page has its own name for the id. */}
        <Routes>
          <Route path="/x/:orgId/:id/:userId/:flowId/:flowRunId" element={page} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return qc;
}

let requests: string[];
const failAll = () => server.use(http.all('*', ({ request }) => {
  requests.push(new URL(request.url).pathname);
  return HttpResponse.json({}, { status: 500 });
}));

beforeEach(() => {
  requests = [];
  useAuthStore.setState({ userPermissions: [{ organizationId: null, permissions: Object.values(PermissionENUM) }, { organizationId: 'o-1', permissions: Object.values(PermissionENUM) }] });
});
afterEach(() => { useAuthStore.setState({ userPermissions: [] }); });

describe('when the first load fails (web-921-02)', () => {
  it.each(Object.keys(PAGES))('%s can ask again', async (name) => {
    failAll();
    show(PAGES[name]!);
    const [retry] = await screen.findAllByRole('button', { name: 'Retry' });
    const before = requests.length;
    await userEvent.click(retry!);
    await waitFor(() => expect(requests.length).toBeGreaterThan(before));
  });
});

describe('when a later load fails (web-921-03)', () => {
  const quote = { id: 'q-1', headlineSummary: 'The quote', status: 'OPEN', organizationId: 'o-1', assignedAdminUserId: null };
  const server1 = { mcpServerId: 'm-1', name: 'The server', slug: 's', mode: 'STATIC', isEnabled: true, toolCount: 0, canonicalUrl: 'https://mcp.example/s' };
  it.each([
    ['AdminQuotesListPage', <AdminQuotesListPage />, { '/admin/pro-service-quotes': { items: [quote], nextCursor: null } }, 'The quote'],
    ['McpServersPage', <McpServersPage />, { '/organizations/o-1/mcp-servers': [server1] }, 'The server'],
    ['ProServiceQuoteSettingsPage', <ProServiceQuoteSettingsPage />, {
      '/admin/pro-service-quotes/settings': { defaultRateLowPerHour: '10', defaultRateHighPerHour: '20', webhookUrl: null },
      '/admin/pro-service-quotes/component-minutes': { items: [{ componentName: 'The component', minutesLow: 1, minutesHigh: 2 }] },
    }, 'The component'],
  ] as [string, ReactElement, Record<string, object>, string][])('%s keeps its content and says that it may be old', async (_name, page, answers, content) => {
    server.use(...Object.entries(answers).map(([path, body]) => http.get(path, () => HttpResponse.json(body))));
    const qc = show(page);
    expect(await screen.findByText(content)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();

    failAll();
    await act(() => qc.invalidateQueries());
    expect(await screen.findByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(screen.getByText(content)).toBeInTheDocument();
  });
});
