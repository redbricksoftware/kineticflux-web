import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { McpServerModeENUM } from '@kineticflux/shared-dto/enums/index';
import type { McpServerResponseDTO } from '@/api/mcp-servers';
import { McpServersPage } from './McpServersPage';

vi.mock('@/api/mcp-servers/useMcpServers', () => ({
  useMcpServers: vi.fn(),
}));

vi.mock('@/api/mcp-servers/useMcpServerMutations', () => ({
  useCreateMcpServer: vi.fn(),
  useUpdateMcpServer: vi.fn(),
  useDeleteMcpServer: vi.fn(),
}));

vi.mock('@/auth/authStore', () => ({
  useAuthStore: (selector: (s: { hasPermission: () => boolean }) => unknown) =>
    selector({ hasPermission: () => true }),
}));

vi.mock('@/stores/alertStore', () => ({
  useAlertStore: vi.fn(),
}));

const serversApi = await import('@/api/mcp-servers/useMcpServers');
const mutationsApi = await import('@/api/mcp-servers/useMcpServerMutations');
const alertMod = await import('@/stores/alertStore');

const mocks = {
  useMcpServers: serversApi.useMcpServers as unknown as Mock,
  useCreateMcpServer: mutationsApi.useCreateMcpServer as unknown as Mock,
  useUpdateMcpServer: mutationsApi.useUpdateMcpServer as unknown as Mock,
  useDeleteMcpServer: mutationsApi.useDeleteMcpServer as unknown as Mock,
  useAlertStore: alertMod.useAlertStore as unknown as Mock,
};

const pushAlert = vi.fn();

const makeServer = (overrides: Partial<McpServerResponseDTO> = {}): McpServerResponseDTO => ({
  mcpServerId: 's-1',
  organizationId: 'org-1',
  name: 'Support Tools',
  slug: 'support-tools',
  canonicalUrl: 'https://app.kineticflux.com/organizations/org-1/mcp/support-tools',
  description: null,
  mode: McpServerModeENUM.SELECTED,
  syncTimeoutMs: 30000,
  isEnabled: true,
  toolCount: 3,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
  ...overrides,
});

function wrap(orgId = 'org-1') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[`/organizations/${orgId}/settings/mcp-servers`]}>
        <Routes>
          <Route path="/organizations/:orgId/settings/mcp-servers" element={<McpServersPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.useMcpServers.mockReturnValue({ data: [makeServer()], isLoading: false });
  mocks.useCreateMcpServer.mockReturnValue({ mutate: vi.fn(), isPending: false });
  mocks.useUpdateMcpServer.mockReturnValue({ mutate: vi.fn(), isPending: false });
  mocks.useDeleteMcpServer.mockReturnValue({ mutate: vi.fn(), isPending: false });
  mocks.useAlertStore.mockImplementation((selector: (s: { push: Mock }) => unknown) =>
    selector({ push: pushAlert }),
  );
});

describe('McpServersPage', () => {
  it('renders the MCP server list', () => {
    render(wrap());
    expect(screen.getByText('Support Tools')).toBeInTheDocument();
    expect(screen.getByText('support-tools')).toBeInTheDocument();
  });

  it('renders EmptyState when there are no servers', () => {
    mocks.useMcpServers.mockReturnValue({ data: [], isLoading: false });
    render(wrap());
    expect(screen.queryByText('Support Tools')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create your first mcp server/i })).toBeInTheDocument();
  });

  it('opens the create modal from the header action', async () => {
    const user = userEvent.setup();
    render(wrap());

    await user.click(screen.getByRole('button', { name: /^create mcp server$/i }));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('defaults the create-modal mode radio to SELECTED (fail-closed)', async () => {
    const user = userEvent.setup();
    render(wrap());

    await user.click(screen.getByRole('button', { name: /^create mcp server$/i }));

    expect(screen.getByRole('radio', { name: /selected flows/i })).toBeChecked();
    expect(screen.getByRole('radio', { name: /all flows except/i })).not.toBeChecked();
    expect(screen.queryByText(/automatically exposed as a tool/i)).not.toBeInTheDocument();
  });

  it('shows the ALL_EXCEPT auto-expose warning only once that mode is chosen', async () => {
    const user = userEvent.setup();
    render(wrap());

    await user.click(screen.getByRole('button', { name: /^create mcp server$/i }));
    await user.click(screen.getByRole('radio', { name: /all flows except/i }));

    expect(screen.getByText(/automatically exposed as a tool/i)).toBeInTheDocument();
  });

  it('renders LoadingState while the list query is pending', () => {
    mocks.useMcpServers.mockReturnValue({ data: undefined, isLoading: true });
    render(wrap());
    expect(screen.getByRole('status')).toBeInTheDocument();
  });
});
