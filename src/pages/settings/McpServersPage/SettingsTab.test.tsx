import type { ReactElement } from 'react';
import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { McpServerModeENUM } from '@kineticflux/shared-dto/enums/index';
import type { McpServerDetailResponseDTO } from '@/api/mcp-servers';
import { SettingsTab } from './SettingsTab';

vi.mock('@/api/mcp-servers/useMcpServerMutations', () => ({
  useUpdateMcpServer: vi.fn(),
}));

vi.mock('@/stores/alertStore', () => ({
  useAlertStore: vi.fn(),
}));

const mutationsApi = await import('@/api/mcp-servers/useMcpServerMutations');
const alertMod = await import('@/stores/alertStore');

const mocks = {
  useUpdateMcpServer: mutationsApi.useUpdateMcpServer as unknown as Mock,
  useAlertStore: alertMod.useAlertStore as unknown as Mock,
};

const pushAlert = vi.fn();
const updateMutate = vi.fn();

function wrap(ui: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{ui}</QueryClientProvider>;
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

beforeEach(() => {
  vi.clearAllMocks();
  mocks.useUpdateMcpServer.mockReturnValue({ mutate: updateMutate, isPending: false, isSuccess: false });
  mocks.useAlertStore.mockImplementation((selector: (s: { push: Mock }) => unknown) =>
    selector({ push: pushAlert }),
  );
});

describe('SettingsTab — renders current values', () => {
  it('pre-fills name, description, timeout, mode, and slug from the server', () => {
    render(
      wrap(
        <SettingsTab
          orgId="org-1"
          server={makeServer({ description: 'A helpful server', syncTimeoutMs: 45000 })}
          canManage
        />,
      ),
    );

    expect(screen.getByLabelText(/^name$/i)).toHaveValue('Support Tools');
    expect(screen.getByLabelText(/description/i)).toHaveValue('A helpful server');
    expect(screen.getByLabelText(/timeout/i)).toHaveValue(45000);
    expect(screen.getByRole('radio', { name: /selected flows/i })).toBeChecked();
    expect(screen.getByLabelText(/^slug$/i)).toHaveValue('support-tools');
  });
});

describe('SettingsTab — general save (name/description/timeout/mode)', () => {
  it('saves only the changed fields via useUpdateMcpServer, omitting mode when unchanged', async () => {
    const user = userEvent.setup();
    render(wrap(<SettingsTab orgId="org-1" server={makeServer()} canManage />));

    await user.clear(screen.getByLabelText(/^name$/i));
    await user.type(screen.getByLabelText(/^name$/i), 'New Name');
    await user.type(screen.getByLabelText(/description/i), 'Some description');
    await user.clear(screen.getByLabelText(/timeout/i));
    await user.type(screen.getByLabelText(/timeout/i), '5000');

    await user.click(screen.getByRole('button', { name: /^save$/i }));

    expect(updateMutate).toHaveBeenCalledWith(
      {
        mcpServerId: 's-1',
        body: { name: 'New Name', description: 'Some description', syncTimeoutMs: 5000 },
      },
      expect.anything(),
    );
  });

  it('includes mode in the save body when the radio selection changes', async () => {
    const user = userEvent.setup();
    render(wrap(<SettingsTab orgId="org-1" server={makeServer({ mode: McpServerModeENUM.SELECTED })} canManage />));

    await user.click(screen.getByRole('radio', { name: /all flows except/i }));
    await user.click(screen.getByRole('button', { name: /^save$/i }));

    expect(updateMutate).toHaveBeenCalledWith(
      { mcpServerId: 's-1', body: { mode: McpServerModeENUM.ALL_EXCEPT } },
      expect.anything(),
    );
  });

  it('shows the ALL_EXCEPT auto-expose warning when that mode is selected', async () => {
    const user = userEvent.setup();
    render(wrap(<SettingsTab orgId="org-1" server={makeServer()} canManage />));

    await user.click(screen.getByRole('radio', { name: /all flows except/i }));

    expect(screen.getByText(/automatically exposed as a tool/i)).toBeInTheDocument();
  });

  it('disables Save when there are no changes', () => {
    render(wrap(<SettingsTab orgId="org-1" server={makeServer()} canManage />));
    expect(screen.getByRole('button', { name: /^save$/i })).toBeDisabled();
  });

  it('rejects a sync timeout below 1000 and disables Save', async () => {
    const user = userEvent.setup();
    render(wrap(<SettingsTab orgId="org-1" server={makeServer()} canManage />));

    await user.clear(screen.getByLabelText(/timeout/i));
    await user.type(screen.getByLabelText(/timeout/i), '500');

    expect(screen.getByText(/must be between 1,000 and 120,000/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^save$/i })).toBeDisabled();
    expect(updateMutate).not.toHaveBeenCalled();
  });

  it('rejects a sync timeout above 120000 and disables Save', async () => {
    const user = userEvent.setup();
    render(wrap(<SettingsTab orgId="org-1" server={makeServer()} canManage />));

    await user.clear(screen.getByLabelText(/timeout/i));
    await user.type(screen.getByLabelText(/timeout/i), '999999');

    expect(screen.getByText(/must be between 1,000 and 120,000/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^save$/i })).toBeDisabled();
    expect(updateMutate).not.toHaveBeenCalled();
  });
});

describe('SettingsTab — slug change (breaking, confirm-gated)', () => {
  it('disables the Change Slug action until the slug value actually changes', () => {
    render(wrap(<SettingsTab orgId="org-1" server={makeServer()} canManage />));
    expect(screen.getByRole('button', { name: /change slug/i })).toBeDisabled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('does NOT open the confirm dialog or mutate when the slug is edited back to its original value', async () => {
    const user = userEvent.setup();
    render(wrap(<SettingsTab orgId="org-1" server={makeServer()} canManage />));

    await user.type(screen.getByLabelText(/^slug$/i), '-x');
    await user.clear(screen.getByLabelText(/^slug$/i));
    await user.type(screen.getByLabelText(/^slug$/i), 'support-tools');

    expect(screen.getByRole('button', { name: /change slug/i })).toBeDisabled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(updateMutate).not.toHaveBeenCalled();
  });

  it('opens a DangerConfirmDialog on slug change, and confirming PATCHes with confirmBreakingSlugChange: true', async () => {
    const user = userEvent.setup();
    render(wrap(<SettingsTab orgId="org-1" server={makeServer()} canManage />));

    await user.clear(screen.getByLabelText(/^slug$/i));
    await user.type(screen.getByLabelText(/^slug$/i), 'new-slug');
    await user.click(screen.getByRole('button', { name: /change slug/i }));

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(updateMutate).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: /change slug/i }));

    expect(updateMutate).toHaveBeenCalledWith(
      { mcpServerId: 's-1', body: { slug: 'new-slug', confirmBreakingSlugChange: true } },
      expect.anything(),
    );
  });

  it('cancelling the confirm dialog does not mutate', async () => {
    const user = userEvent.setup();
    render(wrap(<SettingsTab orgId="org-1" server={makeServer()} canManage />));

    await user.clear(screen.getByLabelText(/^slug$/i));
    await user.type(screen.getByLabelText(/^slug$/i), 'new-slug');
    await user.click(screen.getByRole('button', { name: /change slug/i }));

    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /cancel/i }));

    // headlessui's exit transition resolves asynchronously even with jsdom's
    // zero-length computed transition durations — give it a tick before
    // asserting the dialog has actually unmounted.
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(updateMutate).not.toHaveBeenCalled();
  });
});

describe('SettingsTab — read-only when canManage is false', () => {
  it('renders values as read-only text with no editors and no save/change-slug actions', () => {
    render(
      wrap(
        <SettingsTab
          orgId="org-1"
          server={makeServer({ description: 'A helpful server' })}
          canManage={false}
        />,
      ),
    );

    expect(screen.getByText('Support Tools')).toBeInTheDocument();
    expect(screen.getByText('A helpful server')).toBeInTheDocument();
    expect(screen.getByText('support-tools')).toBeInTheDocument();

    expect(screen.queryByLabelText(/^name$/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/description/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/timeout/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^slug$/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^save$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /change slug/i })).not.toBeInTheDocument();
  });
});
