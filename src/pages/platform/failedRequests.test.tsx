import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ComponentType } from 'react';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { client } from '@/api/client';
import { axiosResponse } from '@/test/axiosResponse';
import { makeAxiosError } from '@/test/makeAxiosError';
import { renderWithProviders } from '@/test/renderWithProviders';
import { AuditLogPage } from './AuditLogPage/AuditLogPage';
import { DashboardPage } from './DashboardPage/DashboardPage';
import { DriftHeatmapPage } from './DriftHeatmapPage/DriftHeatmapPage';
import { EventLogPage } from './EventLogPage/EventLogPage';
import { FailedRunsPage } from './FailedRunsPage/FailedRunsPage';
import { FlowInterfaceHealthPage } from './FlowInterfaceHealthPage/FlowInterfaceHealthPage';
import { FlowsInventoryPage } from './FlowsInventoryPage/FlowsInventoryPage';
import { ImpersonationHistoryPage } from './ImpersonationHistoryPage/ImpersonationHistoryPage';
import { PlatformConnectorVendorHealthPage } from './PlatformConnectorVendorHealthPage/PlatformConnectorVendorHealthPage';
import { PlatformCostUsagePage } from './PlatformCostUsagePage/PlatformCostUsagePage';
import { PlatformHealthPage } from './PlatformHealthPage/PlatformHealthPage';
import { PlatformQueueHealthPage } from './PlatformQueueHealthPage/PlatformQueueHealthPage';
import { PlatformWebhookDeliverabilityPage } from './PlatformWebhookDeliverabilityPage/PlatformWebhookDeliverabilityPage';
import { UnbillableUsagePage } from './UnbillableUsagePage/UnbillableUsagePage';

vi.mock('@/api/platform/useImpersonationCurrent', () => ({ useImpersonationCurrent: () => ({ data: undefined }) }));
vi.mock('./ImpersonationHistoryPage/StartImpersonationForm', () => ({ StartImpersonationForm: ({ open }: { open: boolean }) => (open ? <p>impersonation form</p> : null) }));
vi.mock('@/api/platform/usePlatformHealthEvents', () => ({ usePlatformHealthEvents: () => ({ connected: true }) }));
vi.mock('@/api/platform/usePlatformQueueHealthEvents', () => ({ usePlatformQueueHealthEvents: () => ({ connected: true }) }));

const ORG = '11111111-2222-4333-8444-555555555555';
const at = '2026-12-22T10:00:00.000Z';
const flow = { flowId: 'f1', name: 'Payroll', organizationId: ORG, organizationName: 'Acme', externalOrgId: null, connectorVendors: [], isActive: true, updatedAt: at, lastRunAt: at, lastRunStatus: null, lastEditedByUserId: null, lastEditedByEmail: null };
const event = { id: 'e1', occurredAt: at, eventName: 'run.failed', organizationId: ORG, actorUserId: null, organization: { name: 'Acme' }, actor: null, redactionStatus: 'CLEAN' };
const dashboard = { kpis: { runsTotal: 41, runsFailed: 1, activeOrgs: 1, totalOrgs: 2, runP95Ms: 5 }, runsOverTime: [], topOrgs: [] };
const unbillable = { organizationId: ORG, flowId: null, componentType: 'llm', source: 'RUNNER_DROP', droppedCount: 7, totalInputTokens: 1, totalOutputTokens: 2 };

const get = vi.spyOn(client, 'get');
/** The answers in turn; the last one stays. */
const answer = (...answers: unknown[]) => {
  get.mockReset();
  answers.forEach((a, i) => {
    const impl = () => (a instanceof Error ? Promise.reject(a) : Promise.resolve(axiosResponse(a)));
    if (i === answers.length - 1) get.mockImplementation(impl);
    else get.mockImplementationOnce(impl);
  });
};
const page = (items: unknown[], nextCursor: string | null = null) => ({ items, nextCursor });
const paramsOf = (call: number) => (get.mock.calls.at(call)?.[1] as { params: Record<string, unknown> }).params;
const retry = () => screen.getByRole('button', { name: 'Retry' });

beforeEach(() => {
  get.mockReset();
});

describe.each<[string, ComponentType, object, RegExp]>([
  ['flows', FlowsInventoryPage, flow, /Payroll/],
  ['drift', DriftHeatmapPage, { ...flow, flowName: 'Payroll', vertexId: 'v', componentName: 'http', currentVersion: 1, latestVersion: 2, versionsBehind: 1 }, /Payroll/],
  ['failed runs', FailedRunsPage, { flowRunId: 'r1', organizationId: ORG, organizationName: 'Acme', externalOrgId: null, flowName: 'Payroll', startedAt: at, finishedAt: at, error: null }, /Payroll/],
  ['flow interfaces', FlowInterfaceHealthPage, { ...flow, flowName: 'Payroll', detail: 'd', hasEnabledSchedule: false, affectedMcpServerCount: 0 }, /Payroll/],
  ['audit log', AuditLogPage, { id: 'a1', createdAt: at, actorUserId: 'ada', action: 'org.created', targetOrgId: 'o', metadata: null }, /org\.created/],
  ['event log', EventLogPage, event, /run\.failed/],
  ['impersonations', ImpersonationHistoryPage, { session: { id: 's', startedAt: at, endedAt: null, endReason: null, reason: 'Support case' }, admin: { emailOrUserName: 'a' }, targetUser: { emailOrUserName: 'b' }, targetOrg: { name: 'Acme' }, elevationCount: 0 }, /Support case/],
])('the list of %s (web-052-07)', (_name, Page, row, text) => {
  it('keeps its rows when the next page fails, and asks for that page again', async () => {
    answer(page([row], 'c1'), makeAxiosError(503), page([]));
    renderWithProviders(<Page />);
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("The next rows couldn't be loaded.");
    expect(screen.getByText(text)).toBeInTheDocument();
    fireEvent.click(retry());
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(paramsOf(-1)).toMatchObject({ cursor: 'c1' });
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('has a way to try again when nothing could be loaded', async () => {
    answer(makeAxiosError(503), page([row]));
    renderWithProviders(<Page />);
    await screen.findByRole('alert');
    fireEvent.click(retry());
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe.each<[string, ComponentType, object]>([
  ['queues', PlatformQueueHealthPage, { queues: [], workers: [], wedgedCount: 0, recentFailures: [] }],
  ['connectors', PlatformConnectorVendorHealthPage, { kpi: { totalCalls: 1, totalErrors: 0, errorRate: 0 }, vendors: [], recentFailures: [] }],
  ['costs', PlatformCostUsagePage, { kpi: { totalSpend24hCents: '1', totalComputeMs24h: '1', activeOrgs24h: 1 }, orgs: [], topSpenders: [] }],
  ['webhooks', PlatformWebhookDeliverabilityPage, { inboundKpi: { total: 1, accepted: 1, rejected: 0 }, inboundHourly: [], vendors: [], outboundDlq: [] }],
  ['health', PlatformHealthPage, { entities: [], recentTransitions: [] }],
  ['all organizations', DashboardPage, dashboard],
  ['usage that cannot be billed', UnbillableUsagePage, [unbillable]],
])('the dashboard of %s (web-053-01)', (_name, Page, data) => {
  it('stays when a poll fails, and says that it is not the latest', async () => {
    answer(data, makeAxiosError(503), data);
    const { queryClient } = renderWithProviders(<Page />);
    const heading = await screen.findByRole('heading', { level: 1 });
    await act(() => queryClient.refetchQueries());
    expect(await screen.findByRole('alert')).toHaveTextContent("The latest data couldn't be loaded.");
    expect(heading).toBeInTheDocument();
    fireEvent.click(retry());
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });
});

describe.each<[string, ComponentType, unknown, string, string]>([
  ['all organizations', DashboardPage, dashboard, 'Cross-Org Dashboard', '41'],
  ['usage that cannot be billed', UnbillableUsagePage, [unbillable], 'Time window', 'llm'],
])('the page of %s', (_name, Page, data, label, text) => {
  it('keeps its filters when another period cannot be loaded, and has a way to try again (web-053-01)', async () => {
    answer(data, makeAxiosError(503), data);
    renderWithProviders(<Page />);
    await screen.findByText(text);
    const period = screen.getByLabelText(label);
    fireEvent.change(period, { target: { value: '7d' } });
    await screen.findByRole('alert');
    expect(screen.getByLabelText(label)).toBe(period);
    expect(period).toHaveValue('7d');
    fireEvent.click(retry());
    expect(await screen.findByText(text)).toBeInTheDocument();
  });
});

describe('the filters of the event log (web-052-01)', () => {
  it.each([
    ['REFINE_QUERY_TOO_BROAD', /Query too broad/],
    ['EVENT_NAME_WILDCARD_INVALID', /\* can only be the last character/],
  ])('stay when svc refuses them with %s, which is said', async (code, text) => {
    answer(page([event]), makeAxiosError(400, { code }), page([event]));
    renderWithProviders(<EventLogPage />);
    await screen.findByText('run.failed');
    const name = screen.getByLabelText('Event name');
    fireEvent.change(name, { target: { value: '*.x' } });
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    fireEvent.change(name, { target: { value: 'run.*' } });
    expect(await screen.findByText('run.failed')).toBeInTheDocument();
  });

  it.each([['Organization', 'organizationId'], ['Actor', 'actorUserId']])('sends the ID of %s only when it is complete', async (label, param) => {
    answer(page([event]));
    renderWithProviders(<EventLogPage />);
    await screen.findByText('run.failed');
    fireEvent.change(screen.getByLabelText(label), { target: { value: ORG.slice(0, 20) } });
    expect(await screen.findByText('Not used until the ID is complete.')).toBeInTheDocument();
    expect(get.mock.calls.every((_, i) => paramsOf(i)[param] === undefined)).toBe(true);
    fireEvent.change(screen.getByLabelText(label), { target: { value: ORG } });
    await waitFor(() => expect(paramsOf(-1)[param]).toBe(ORG));
    expect(screen.queryByText('Not used until the ID is complete.')).not.toBeInTheDocument();
  });
});

describe('the list of flows', () => {
  it('keeps the filters, with their values, while it loads and when it fails (web-052-02)', async () => {
    answer(page([flow]));
    renderWithProviders(<FlowsInventoryPage />);
    await screen.findByText('Payroll');
    const search = screen.getByLabelText('Search');
    let refuse!: (e: Error) => void;
    get.mockReset();
    get.mockImplementation(() => new Promise((_, reject) => { refuse = reject; }));
    fireEvent.change(search, { target: { value: 'acme' } });
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'false' } });
    fireEvent.change(screen.getByLabelText('Org'), { target: { value: 'not-an-id' } });
    await waitFor(() => expect(paramsOf(-1)).toMatchObject({ search: 'acme', isActive: false }));
    expect(paramsOf(-1).organizationId).toBeUndefined();
    expect(screen.getByText('Not used until the ID is complete.')).toBeInTheDocument();
    // The rows of before stay meanwhile.
    expect(screen.getByText('Payroll')).toBeInTheDocument();
    act(() => refuse(makeAxiosError(503)));
    await screen.findByRole('alert');
    expect(screen.getByLabelText('Search')).toBe(search);
    expect(search).toHaveValue('acme');
    expect(screen.getByLabelText('Status')).toHaveValue('false');
  });

  it('opens a flow with a link, and leaves the keyboard on the button to that button (web-052-04)', async () => {
    answer(page([flow]));
    renderWithProviders(
      <Routes>
        <Route path="/" element={<FlowsInventoryPage />} />
        <Route path="/platform/flows/:org/:flow" element={<p>the flow</p>} />
      </Routes>,
    );
    const link = await screen.findByRole('link', { name: 'Payroll' });
    expect(link).toHaveAttribute('href', `/platform/flows/${ORG}/f1`);
    const row = link.closest('tr')!;
    expect(row).not.toHaveAttribute('role');
    const button = within(row).getByRole('button', { name: 'Impersonate' });
    // `false` would mean that the row had taken the key, and then the browser presses no button.
    expect(fireEvent.keyDown(button, { key: 'Enter' })).toBe(true);
    expect(screen.queryByText('the flow')).not.toBeInTheDocument();
    fireEvent.click(button);
    expect(screen.getByText('impersonation form')).toBeInTheDocument();
    fireEvent.click(within(row).getByText('Acme'));
    expect(await screen.findByText('the flow')).toBeInTheDocument();
  });
});

it('the drift page does not say that all is up to date while there is more to look through (web-918-02)', async () => {
  answer(page([], 'c1'), page([]));
  renderWithProviders(<DriftHeatmapPage />);
  expect(await screen.findByText('Nothing found so far. There is more to look through.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
  await waitFor(() => expect(screen.queryByText(/Nothing found so far/)).not.toBeInTheDocument());
});
