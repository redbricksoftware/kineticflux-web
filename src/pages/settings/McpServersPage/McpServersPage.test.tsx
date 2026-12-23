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

// A plain vi.fn() (rather than a fixed `hasPermission: () => true` factory) so
// individual tests/describe blocks can override the permission outcome — this
// is what lets the read-only vs. managed gating tests below actually prove
// something, instead of every test running under a single hardcoded permission.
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
  useMcpServers: serversApi.useMcpServers as unknown as Mock,
  useCreateMcpServer: mutationsApi.useCreateMcpServer as unknown as Mock,
  useUpdateMcpServer: mutationsApi.useUpdateMcpServer as unknown as Mock,
  useDeleteMcpServer: mutationsApi.useDeleteMcpServer as unknown as Mock,
  useAuthStore: authMod.useAuthStore as unknown as Mock,
  useAlertStore: alertMod.useAlertStore as unknown as Mock,
};

function mockPermission(canManage: boolean) {
  mocks.useAuthStore.mockImplementation((selector: (s: { hasPermission: () => boolean; userPermissions: unknown[] }) => unknown) =>
    selector({ hasPermission: () => canManage, userPermissions: [] }),
  );
}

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
  mockPermission(true);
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

// Fix wave 1 (review gap): the tests above all ran under a hardcoded
// `hasPermission: () => true`, so nothing proved the MCP_SERVER_MANAGE UI
// gating (disabled Switch, hidden DeleteButton, hidden create affordance)
// actually holds. These two describe blocks exercise both branches of
// `canManage` so a future regression (e.g. dropping `disabled={!canManage}`
// on the Switch, or the `{canManage && <DeleteButton/>}` guard) fails here.
describe('McpServersPage — read-only (MCP_SERVER_MANAGE absent)', () => {
  beforeEach(() => {
    mockPermission(false);
  });

  it('disables the enabled Switch (real disabled, not cosmetic)', () => {
    render(wrap());
    expect(screen.getByRole('switch', { name: /enable support tools/i })).toBeDisabled();
  });

  it('does not fire the update mutation when the disabled Switch is clicked', async () => {
    const user = userEvent.setup();
    const mutate = vi.fn();
    mocks.useUpdateMcpServer.mockReturnValue({ mutate, isPending: false });
    render(wrap());

    // userEvent respects the native `disabled` state and will not dispatch a
    // click to a disabled control — this proves the gate is load-bearing, not
    // just a visual `toBeDisabled()` assertion that a styling-only change
    // could satisfy.
    await user.click(screen.getByRole('switch', { name: /enable support tools/i }));

    expect(mutate).not.toHaveBeenCalled();
  });

  it('hides the Delete button from the DOM', () => {
    render(wrap());
    expect(screen.queryByRole('button', { name: /^delete$/i })).not.toBeInTheDocument();
  });

  it('hides the header "Create MCP Server" action when servers are present', () => {
    render(wrap());
    expect(screen.queryByRole('button', { name: /^create mcp server$/i })).not.toBeInTheDocument();
  });

  it('hides the EmptyState "Create Your First MCP Server" action when there are no servers', () => {
    mocks.useMcpServers.mockReturnValue({ data: [], isLoading: false });
    render(wrap());
    expect(
      screen.queryByRole('button', { name: /create your first mcp server/i }),
    ).not.toBeInTheDocument();
  });

  it('still shows the read-only "Open" navigation action (viewing detail only requires MCP_SERVER_READ)', () => {
    render(wrap());
    expect(screen.getByRole('button', { name: /^open$/i })).toBeInTheDocument();
  });
});

describe('McpServersPage — the list cannot be loaded', () => {
  it('says so and offers a retry, not that there are none (web-058-05)', async () => {
    const refetch = vi.fn();
    mocks.useMcpServers.mockReturnValue({ data: undefined, isLoading: false, isError: true, refetch });
    render(wrap());
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load the MCP servers.');
    expect(screen.queryByText('No MCP servers configured')).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});

describe('McpServersPage — managed (MCP_SERVER_MANAGE granted)', () => {
  beforeEach(() => {
    mockPermission(true);
  });

  it('leaves the enabled Switch interactive', () => {
    render(wrap());
    expect(screen.getByRole('switch', { name: /enable support tools/i })).toBeEnabled();
  });

  it('shows the Delete button', () => {
    render(wrap());
    expect(screen.getByRole('button', { name: /^delete$/i })).toBeInTheDocument();
  });

  it('shows the header "Create MCP Server" action when servers are present', () => {
    render(wrap());
    expect(screen.getByRole('button', { name: /^create mcp server$/i })).toBeInTheDocument();
  });
});
