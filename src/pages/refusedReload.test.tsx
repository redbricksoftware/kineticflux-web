import { act, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { client } from '@/api/client';
import { useAuthStore } from '@/auth/authStore';
import { axiosResponse } from '@/test/axiosResponse';
import { makeAxiosError } from '@/test/makeAxiosError';
import { renderWithProviders } from '@/test/renderWithProviders';
import { OrganizationDetailPage } from './admin/OrganizationDetailPage/OrganizationDetailPage';
import { AdminQuoteDetailPage } from './admin/quotes/AdminQuoteDetailPage';
import { UserDetailPage } from './admin/UserDetailPage/UserDetailPage';
import { FlowReadOnlyPage } from './platform/FlowReadOnlyPage/FlowReadOnlyPage';
import { PlatformRunDetailPage } from './platform/PlatformRunDetailPage/PlatformRunDetailPage';
import { QuoteDetailPage } from './quotes/QuoteDetailPage';
import { SecretsPage } from './SecretsPage/SecretsPage';
import { McpServerDetail } from './settings/McpServersPage/McpServerDetail';

vi.mock('@/auth/useActiveOrgId', () => ({ useActiveOrgId: () => 'o-1', useNavOrgId: () => 'o-1' }));

const at = '2026-12-22T10:00:00.000Z';
const quote = { id: 'i-1', headlineSummary: 'Payroll', status: 'OPEN', organizationId: 'o-1', submittedAt: at, estimatedMinutesLow: 1, estimatedMinutesHigh: 2, flowSnapshot: null };
const get = vi.spyOn(client, 'get');
beforeEach(() => {
  get.mockReset();
  useAuthStore.setState({ hasPermission: () => true });
});

// The canvas has the same test in FlowsCanvasPage.test.tsx, the inspected run in RunInspectPage.test.tsx.
describe.each<[string, ReactElement, string, unknown, string | RegExp]>([
  ['a quote', <QuoteDetailPage />, '/organizations/o-1/pro-service-quotes/i-1', quote, 'Payroll'],
  ['a quote, for staff', <AdminQuoteDetailPage />, '/admin/pro-service-quotes/i-1', quote, 'Payroll'],
  ['an MCP server', <McpServerDetail />, '/organizations/o-1/mcp-servers/i-1', { mcpServerId: 'i-1', name: 'Payroll', slug: 's', mode: 'SELECTED', isEnabled: true, toolCount: 0, tools: [], canonicalUrl: 'https://mcp.example/s' }, 'Payroll'],
  ['the secrets', <SecretsPage />, '/organizations/o-1/secret-refs', [{ secretRefId: 's-1', name: 'Payroll', createdAt: at }], 'Payroll'],
  ['a user', <UserDetailPage />, '/admin/users/u-1', { userId: 'u-1', name: 'Payroll', emailOrUserName: 'p@example.com', isAccountActive: true, createdAt: at, memberships: [], platformRole: null }, 'Payroll'],
  ['an organization', <OrganizationDetailPage />, '/organizations/o-1', { organizationId: 'o-1', name: 'Payroll', slug: 'p', isActive: true, createdAt: at, updatedAt: at }, 'Payroll'],
  ['a flow, for staff', <FlowReadOnlyPage />, '/platform/flows/o-1/f-1', { flowId: 'f-1', name: 'Payroll', organizationId: 'o-1', organizationName: 'Acme', externalOrgId: null, data: null, updatedAt: at }, /Payroll/],
  ['a run, for staff', <PlatformRunDetailPage />, '/platform/runs/r-1', { flowRunId: 'r-1', organizationId: 'o-1', organizationName: 'Acme', externalOrgId: null, flowId: 'f-1', flowName: 'Payroll', flowVersionId: null, status: 'FAILED', triggeredBy: 'MANUAL', enqueuedAt: at, startedAt: null, finishedAt: null, attempt: 1, maxRetries: 3, totalCostMicros: '0', error: null }, 'Payroll'],
])('%s that is loaded again (web-924-05)', (_name, page, path, body, text) => {
  it.each([[403, false], [404, false], [500, true]])('%i: stays is %s', async (status, stays) => {
    let failing = false;
    get.mockImplementation((url) => (failing && url === path ? Promise.reject(makeAxiosError(status)) : Promise.resolve(axiosResponse(url === path ? body : []))));
    const { queryClient } = renderWithProviders(
      <Routes><Route path="/x/:orgId/:id/:userId/:flowId/:flowRunId" element={page} /></Routes>,
      { initialEntries: ['/x/o-1/i-1/u-1/f-1/r-1'] },
    );
    await waitFor(() => expect(screen.getAllByText(text).length).toBeGreaterThan(0));
    failing = true;
    await act(() => queryClient.refetchQueries());
    if (stays) {
      expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);
      expect(screen.getAllByText(text).length).toBeGreaterThan(0);
    } else {
      expect(await screen.findByText(status === 403 ? /You may not see this/ : /You may not see this|not found/i)).toBeInTheDocument();
      expect(screen.queryByText(text)).not.toBeInTheDocument();
      expect(JSON.stringify(queryClient.getQueryCache().getAll().map((q) => q.state.data))).not.toContain('Payroll');
    }
  });
});
