import type { ReactElement } from 'react';
import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { McpServerModeENUM } from '@kineticflux/shared-dto/enums/index';
import type { McpClientResponseDTO, McpServerDetailResponseDTO } from '@/api/mcp-servers';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ClientsTab } from './ClientsTab';

vi.mock('@/api/mcp-servers/useMcpServers', () => ({
  useMcpClients: vi.fn(),
}));

vi.mock('@/api/mcp-servers/useMcpServerMutations', () => ({
  useMintMcpClient: vi.fn(),
  useRevokeMcpClient: vi.fn(),
}));

vi.mock('@/stores/alertStore', () => ({
  useAlertStore: vi.fn(),
}));

const clientsApi = await import('@/api/mcp-servers/useMcpServers');
const mutationsApi = await import('@/api/mcp-servers/useMcpServerMutations');
const alertMod = await import('@/stores/alertStore');

const mocks = {
  useMcpClients: clientsApi.useMcpClients as unknown as Mock,
  useMintMcpClient: mutationsApi.useMintMcpClient as unknown as Mock,
  useRevokeMcpClient: mutationsApi.useRevokeMcpClient as unknown as Mock,
  useAlertStore: alertMod.useAlertStore as unknown as Mock,
};

const pushAlert = vi.fn();
const mintMutate = vi.fn();
const revokeMutate = vi.fn();

function wrap(ui: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}><RouterProvider router={createMemoryRouter([{ path: '/', element: ui }])} /></QueryClientProvider>;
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

const makeClient = (overrides: Partial<McpClientResponseDTO> = {}): McpClientResponseDTO => ({
  clientId: 'client_abc123',
  clientName: 'zapier-integration',
  disabledAt: null,
  lastUsedAt: null,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  ...overrides,
});

const SECRET_REVEAL = {
  clientId: 'client_new_999',
  clientSecret: 'SUPER-SECRET-VALUE-ABCDEFGHIJKLMNOP',
  clientName: 'new-client',
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.useMcpClients.mockReturnValue({ data: [], isLoading: false, isError: false });
  mocks.useMintMcpClient.mockReturnValue({ mutate: mintMutate, isPending: false });
  mocks.useRevokeMcpClient.mockReturnValue({ mutate: revokeMutate, isPending: false });
  mocks.useAlertStore.mockImplementation((selector: (s: { push: Mock }) => unknown) =>
    selector({ push: pushAlert }),
  );
});

describe('ClientsTab — mint + one-time secret reveal', () => {
  it('mints a client and shows the secret exactly once via the reveal modal', async () => {
    mintMutate.mockImplementation((_vars, opts: { onSuccess: (data: typeof SECRET_REVEAL) => void }) => {
      opts.onSuccess(SECRET_REVEAL);
    });
    const user = userEvent.setup();
    render(wrap(<ClientsTab orgId="org-1" server={makeServer()} canManage />));

    await user.type(screen.getByLabelText(/client name/i), 'new-client');
    await user.click(screen.getByRole('button', { name: /^create client$/i }));

    expect(mintMutate).toHaveBeenCalledWith(
      { mcpServerId: 's-1', body: { clientName: 'new-client' } },
      expect.anything(),
    );

    // The reveal modal shows the client id + secret.
    expect(screen.getByText(SECRET_REVEAL.clientId)).toBeInTheDocument();
    expect(screen.getByText(SECRET_REVEAL.clientSecret)).toBeInTheDocument();

    // Non-dismissable except via the explicit Done button — Escape is inert.
    await user.keyboard('{Escape}');
    expect(screen.getByText(SECRET_REVEAL.clientSecret)).toBeInTheDocument();

    // The mint input is cleared after a successful mint.
    expect(screen.getByLabelText(/client name/i)).toHaveValue('');

    // Dismiss via the explicit button — the secret is gone from the DOM,
    // never re-shown (the reveal state is one-shot local state, not re-fetchable).
    await user.click(screen.getByRole('button', { name: /done/i }));
    expect(screen.queryByText(SECRET_REVEAL.clientSecret)).not.toBeInTheDocument();
  });

  it('disables Create client until a non-empty name is entered', () => {
    render(wrap(<ClientsTab orgId="org-1" server={makeServer()} canManage />));
    expect(screen.getByRole('button', { name: /^create client$/i })).toBeDisabled();
  });
});

describe('ClientsTab — client list', () => {
  it('renders client metadata only — no secret is ever shown in the list', () => {
    mocks.useMcpClients.mockReturnValue({
      data: [makeClient({ clientId: 'c-1', clientName: 'Active Client' })],
      isLoading: false,
      isError: false,
    });
    render(wrap(<ClientsTab orgId="org-1" server={makeServer()} canManage />));

    expect(screen.getByText('Active Client')).toBeInTheDocument();
    // The list DTO carries no secret field — assert none of the reveal
    // modal's secret-only copy ever leaks into the list render.
    expect(screen.queryByText(/client secret/i)).not.toBeInTheDocument();
    expect(screen.queryByText(SECRET_REVEAL.clientSecret)).not.toBeInTheDocument();
  });

  it('shows a revoked badge for a disabled client and hides its revoke action', () => {
    mocks.useMcpClients.mockReturnValue({
      data: [
        makeClient({ clientId: 'c-1', clientName: 'Active Client' }),
        makeClient({ clientId: 'c-2', clientName: 'Revoked Client', disabledAt: new Date('2026-02-01T00:00:00Z') }),
      ],
      isLoading: false,
      isError: false,
    });
    render(wrap(<ClientsTab orgId="org-1" server={makeServer()} canManage />));

    const revokedRow = screen.getByText('Revoked Client').closest('li');
    expect(revokedRow).not.toBeNull();
    expect(within(revokedRow!).getByText('Revoked')).toBeInTheDocument();
    expect(within(revokedRow!).queryByRole('button', { name: /revoke/i })).not.toBeInTheDocument();

    const activeRow = screen.getByText('Active Client').closest('li');
    expect(within(activeRow!).getByRole('button', { name: /revoke/i })).toBeInTheDocument();
  });

  it('shows an empty message when there are no clients', () => {
    render(wrap(<ClientsTab orgId="org-1" server={makeServer()} canManage />));
    expect(screen.getByText(/no clients yet/i)).toBeInTheDocument();
  });
});

describe('ClientsTab — revoke', () => {
  it('opens a confirm dialog and calls the revoke mutation on confirm', async () => {
    mocks.useMcpClients.mockReturnValue({
      data: [makeClient({ clientId: 'c-1', clientName: 'Active Client' })],
      isLoading: false,
      isError: false,
    });
    const user = userEvent.setup();
    render(wrap(<ClientsTab orgId="org-1" server={makeServer()} canManage />));

    await user.click(screen.getByRole('button', { name: /revoke/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    const dialog = within(screen.getByRole('dialog'));
    await user.click(dialog.getByRole('button', { name: /^revoke$/i }));

    expect(revokeMutate).toHaveBeenCalledWith({ mcpServerId: 's-1', clientId: 'c-1' }, expect.anything());
  });
});

describe('ClientsTab — canManage gating', () => {
  it('hides the mint form and revoke actions when canManage is false', () => {
    mocks.useMcpClients.mockReturnValue({
      data: [makeClient({ clientId: 'c-1', clientName: 'Active Client' })],
      isLoading: false,
      isError: false,
    });
    render(wrap(<ClientsTab orgId="org-1" server={makeServer()} canManage={false} />));

    expect(screen.queryByLabelText(/client name/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^create client$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /revoke/i })).not.toBeInTheDocument();
  });
});
