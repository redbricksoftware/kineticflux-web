import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { McpServerModeENUM } from '@kineticflux/shared-dto/enums/index';
import type { McpServerDetailResponseDTO } from '@/api/mcp-servers';
import { McpServerDetail } from './McpServerDetail';

vi.mock('@/api/mcp-servers/useMcpServers', () => ({
  useMcpServer: vi.fn(),
  useEligibleFlows: vi.fn(),
}));

vi.mock('@/api/mcp-servers/useMcpServerMutations', () => ({
  useUpdateMcpServer: vi.fn(),
  useAssignFlow: vi.fn(),
  useRemoveFlow: vi.fn(),
}));

vi.mock('@/auth/authStore', () => ({
  useAuthStore: vi.fn(),
}));

vi.mock('@/stores/alertStore', () => ({
  useAlertStore: vi.fn(),
}));

const serversApi = await import('@/api/mcp-servers/useMcpServers');
const mutationsApi = await import('@/api/mcp-servers/useMcpServerMutations');
const authMod = await import('@/auth/authStore');
const alertMod = await import('@/stores/alertStore');

const mocks = {
  useMcpServer: serversApi.useMcpServer as unknown as Mock,
  useEligibleFlows: serversApi.useEligibleFlows as unknown as Mock,
  useUpdateMcpServer: mutationsApi.useUpdateMcpServer as unknown as Mock,
  useAssignFlow: mutationsApi.useAssignFlow as unknown as Mock,
  useRemoveFlow: mutationsApi.useRemoveFlow as unknown as Mock,
  useAuthStore: authMod.useAuthStore as unknown as Mock,
  useAlertStore: alertMod.useAlertStore as unknown as Mock,
};

const pushAlert = vi.fn();

function mockPermission(canManage: boolean) {
  mocks.useAuthStore.mockImplementation((selector: (s: { hasPermission: () => boolean; userPermissions: unknown[] }) => unknown) =>
    selector({ hasPermission: () => canManage, userPermissions: [] }),
  );
}

const makeServer = (overrides: Partial<McpServerDetailResponseDTO> = {}): McpServerDetailResponseDTO => ({
  mcpServerId: 's-1',
  organizationId: 'org-1',
  name: 'Support Tools',
  slug: 'support-tools',
  canonicalUrl: 'https://app.kineticflux.com/organizations/org-1/mcp/support-tools',
  description: null,
  mode: McpServerModeENUM.SELECTED,
  syncTimeoutMs: 30000,
  isEnabled: true,
  toolCount: 0,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
  tools: [],
  ...overrides,
});

function wrap() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/organizations/org-1/settings/mcp-servers/s-1']}>
        <Routes>
          <Route path="/organizations/:orgId/settings/mcp-servers/:id" element={<McpServerDetail />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.useMcpServer.mockReturnValue({ data: makeServer(), isLoading: false, isError: false });
  mocks.useEligibleFlows.mockReturnValue({ data: [], isLoading: false, isError: false });
  mocks.useUpdateMcpServer.mockReturnValue({ mutate: vi.fn(), isPending: false });
  mocks.useAssignFlow.mockReturnValue({ mutate: vi.fn(), isPending: false });
  mocks.useRemoveFlow.mockReturnValue({ mutate: vi.fn(), isPending: false });
  mockPermission(true);
  mocks.useAlertStore.mockImplementation((selector: (s: { push: Mock }) => unknown) =>
    selector({ push: pushAlert }),
  );
});

describe('McpServerDetail', () => {
  it('renders the server header (name, slug, mode badge, canonical URL)', () => {
    render(wrap());
    expect(screen.getByRole('heading', { name: 'Support Tools' })).toBeInTheDocument();
    expect(screen.getByText('support-tools')).toBeInTheDocument();
    expect(screen.getByText('Selected flows')).toBeInTheDocument();
    expect(screen.getByText('app.kineticflux.com/organizations/org-1/mcp/support-tools')).toBeInTheDocument();
  });

  it('renders the tab nav with Flows selected by default', () => {
    render(wrap());
    expect(screen.getByRole('tab', { name: 'Flows' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Clients' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('tab', { name: 'Connection' })).toHaveAttribute('aria-selected', 'false');
  });

  it('renders the Flows tab content (delegates to FlowsTab)', () => {
    render(wrap());
    expect(screen.getByText(/no tools are currently exposed/i)).toBeInTheDocument();
  });

  it('renders LoadingState while the detail query is pending', () => {
    mocks.useMcpServer.mockReturnValue({ data: undefined, isLoading: true, isError: false });
    render(wrap());
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('renders a could-not-load message when the detail query errors', () => {
    mocks.useMcpServer.mockReturnValue({ data: undefined, isLoading: false, isError: true });
    render(wrap());
    expect(screen.getByText(/could not load this mcp server/i)).toBeInTheDocument();
  });

  it('keeps the page, with what is typed in it, when a refetch fails (web-058-06)', async () => {
    const { rerender } = render(wrap());
    const user = userEvent.setup();
    await user.click(screen.getByRole('tab', { name: 'Settings' }));
    const name = screen.getByDisplayValue('Support Tools');
    await user.type(name, ' 2');
    mocks.useMcpServer.mockReturnValue({ data: makeServer(), isLoading: false, isError: true });
    rerender(wrap());
    expect(screen.getByDisplayValue('Support Tools 2')).toBe(name);
    expect(screen.getByText(/may be out of date/)).toBeInTheDocument();
  });

  it('disables the enabled Switch when MCP_SERVER_MANAGE is absent', () => {
    mockPermission(false);
    render(wrap());
    expect(screen.getByRole('switch', { name: /enable support tools/i })).toBeDisabled();
  });

  it('leaves the enabled Switch interactive when MCP_SERVER_MANAGE is granted', () => {
    render(wrap());
    expect(screen.getByRole('switch', { name: /enable support tools/i })).toBeEnabled();
  });
});
