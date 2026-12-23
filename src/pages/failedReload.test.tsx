import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { Route, Routes } from 'react-router';
import { TimeRangeENUM } from '@kineticflux/shared-dto/enums/index';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { client } from '@/api/client';
import { useAuthStore } from '@/auth/authStore';
import { axiosResponse } from '@/test/axiosResponse';
import { makeAxiosError } from '@/test/makeAxiosError';
import { renderWithProviders } from '@/test/renderWithProviders';
import { OrganizationDetailPage } from './admin/OrganizationDetailPage/OrganizationDetailPage';
import { OrganizationsPage } from './admin/OrganizationsPage/OrganizationsPage';
import { UserDetailPage } from './admin/UserDetailPage/UserDetailPage';
import { UsersPage } from './admin/UsersPage/UsersPage';
import { RunHistoryTab } from './FlowsCanvasPage/toolbar/SettingsDrawer/tabs/RunHistoryTab';
import { ConnectorHealthDonut } from './HomePage/widgets/ConnectorHealthDonut/ConnectorHealthDonut';
import { ConnectorStatusTable } from './HomePage/widgets/ConnectorStatusTable/ConnectorStatusTable';
import { KpiStrip } from './HomePage/widgets/KpiStrip/KpiStrip';
import { RecentAlerts } from './HomePage/widgets/RecentAlerts/RecentAlerts';
import { SuccessHeatmap } from './HomePage/widgets/SuccessHeatmap/SuccessHeatmap';
import { ThroughputChart } from './HomePage/widgets/ThroughputChart/ThroughputChart';
import { TopFlows } from './HomePage/widgets/TopFlows/TopFlows';
import { LogsPage } from './LogsPage/LogsPage';
import { DeletedFlowsPage } from './platform/DeletedFlowsPage/DeletedFlowsPage';

vi.mock('@/auth/useActiveOrgId', () => ({ useActiveOrgId: () => 'org-1', useNavOrgId: () => 'org-1' }));

const at = '2026-12-22T10:00:00.000Z';
const kpi = (current: number) => ({ current, previous: 1, deltaPct: 1, deltaDirection: 'UP' });
const run = { flowRunId: '11111111-2222-4333-8444-555555555555', flowId: 'f1', flowName: 'Payroll', organizationId: 'org-1', status: 'SUCCEEDED', triggeredBy: 'MANUAL', enqueuedAt: at, startedAt: at, finishedAt: at, chainCount: 0 };
const org = { organizationId: 'org-1', name: 'Acme', slug: 'acme', isActive: true, createdAt: at, updatedAt: at };
const user = { userId: 'u1', name: 'Ada', emailOrUserName: 'ada@example.com', isActive: true, createdAt: at, updatedAt: at, memberships: [], platformRole: null };
const range = TimeRangeENUM.LAST_24H;

const get = vi.spyOn(client, 'get');
let isDown = false;
/** What svc answers for the paths that end so; an empty list for any other. */
function answer(path: string, body: unknown) {
  isDown = false;
  get.mockImplementation((url) =>
    isDown ? Promise.reject(makeAxiosError(503)) : Promise.resolve(axiosResponse(url.endsWith(path) ? body : [])),
  );
}
const route = (path: string, element: ReactNode) => (
  <Routes>
    <Route path={path} element={element} />
  </Routes>
);

beforeEach(() => {
  get.mockReset();
  useAuthStore.setState({ hasPermission: () => true });
});

const NOTE = "The latest data couldn't be loaded. What you see was loaded earlier.";

describe.each<[string, string, unknown, ReactNode, string | RegExp, string?]>([
  ['Runs & Logs', '/runs', [run], <LogsPage />, 'f1…'],
  ['the runs of a flow', '/runs', [run], <RunHistoryTab orgId="org-1" flowId="f1" dirty={false} onSave={() => Promise.resolve(true)} onDiscard={() => {}} />, /11111111/],
  ['the figures', '/dashboard/kpis', { activeConnectors: kpi(4711), eventsPerMin: kpi(1), errorRatePct: kpi(1), avgLatencyMs: kpi(1), slaCompliancePct: kpi(1) }, <KpiStrip orgId="org-1" range={range} />, '4,711'],
  ['the busiest flows', '/dashboard/top-flows', [{ flowId: 'f1', flowName: 'Payroll', totalRuns: 5, successPct: 80 }], <TopFlows orgId="org-1" range={range} />, 'Payroll'],
  ['connector health', '/dashboard/connector-health', { healthy: 3, degraded: 1, error: 0, paused: 2, total: 6 }, <ConnectorHealthDonut orgId="org-1" range={range} />, /Healthy 3/],
  ['no connectors', '/dashboard/connector-health', { healthy: 0, degraded: 0, error: 0, paused: 0, total: 0 }, <ConnectorHealthDonut orgId="org-1" range={range} />, 'No connectors configured yet.'],
  ['throughput', '/dashboard/throughput', { buckets: [], bucketSizeSeconds: 3600 }, <ThroughputChart orgId="org-1" range={range} />, 'No traffic in this window.'],
  ['the heatmap', '/dashboard/heatmap', { flowIds: ['f1'], flowNames: { f1: 'Payroll' }, cells: [] }, <SuccessHeatmap orgId="org-1" />, 'Payroll'],
  ['connector status', '/dashboard/connector-status', [{ vendor: 'slack', displayName: 'Slack', status: 'HEALTHY', errorRatePct: 1, p50LatencyMs: 1, totalRuns: 1 }], <ConnectorStatusTable orgId="org-1" range={range} />, 'Slack'],
  ['alerts', '/dashboard/alerts', [{ alertId: 'a1', severity: 'ERROR', title: 'Payroll failed', ageMs: 6, sourceRunId: null }], <RecentAlerts orgId="org-1" />, 'Payroll failed'],
  ['organizations', '/organizations', { items: [org], total: 1, page: 1, pageSize: 50 }, <OrganizationsPage />, 'Acme'],
  ['an organization', '/organizations/org-1', org, route('/o/:orgId', <OrganizationDetailPage />), 'slug', '/o/org-1'],
  ['users', '/admin/users', { items: [user], total: 1, page: 1, pageSize: 50 }, <UsersPage />, 'Ada'],
  ['a user', '/admin/users/u1', user, route('/u/:userId', <UserDetailPage />), 'email', '/u/u1'],
])('%s (web-920-02)', (_name, path, body, element, text, entry = '/') => {
  // A heading for the pages with forms: the texts in those are often there twice.
  const shown = () => (text === 'slug' ? screen.findByRole('heading', { name: 'Acme' }) : text === 'email' ? screen.findByRole('heading', { name: 'Ada' }) : screen.findByText(text));

  it('stays when it cannot be loaded again, and says so', async () => {
    answer(path, body);
    const { queryClient } = renderWithProviders(element, { initialEntries: [entry] });
    await shown();
    isDown = true;
    await act(() => queryClient.refetchQueries());
    expect((await screen.findAllByText(NOTE))[0]).toBeInTheDocument();
    expect(await shown()).toBeInTheDocument();
    isDown = false;
    for (const retry of screen.getAllByRole('button', { name: 'Retry' })) fireEvent.click(retry);
    await waitFor(() => expect(screen.queryByText(NOTE)).not.toBeInTheDocument());
    expect(await shown()).toBeInTheDocument();
  });
});

describe('the deleted flows (web-920-02)', () => {
  it('stay when they cannot be loaded again, and can be asked for again when there were none', async () => {
    get.mockImplementation((url) => {
      if (url.includes('lookup')) return Promise.resolve(axiosResponse({ items: [{ organizationId: 'org-1', name: 'Acme', externalOrgId: null }] }));
      if (isDown) return Promise.reject(makeAxiosError(503));
      return Promise.resolve(axiosResponse({ items: [{ flowId: 'f1', name: 'Payroll', organizationName: 'Acme', externalOrgId: null, deletedAt: at, deletedByEmail: null }], total: 1, page: 1, pageSize: 50 }));
    });
    isDown = true;
    const { queryClient } = renderWithProviders(<DeletedFlowsPage />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Acme' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Acme' }));
    const retry = await screen.findByRole('button', { name: 'Retry' });
    isDown = false;
    fireEvent.click(retry);
    expect(await screen.findByText('Payroll')).toBeInTheDocument();
    isDown = true;
    await act(() => queryClient.refetchQueries());
    expect(await screen.findByText(NOTE)).toBeInTheDocument();
    expect(screen.getByText('Payroll')).toBeInTheDocument();
  });
});
