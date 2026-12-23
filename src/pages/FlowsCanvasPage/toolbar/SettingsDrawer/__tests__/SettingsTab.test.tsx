import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { SettingsTab } from '../tabs/SettingsTab';
import type { PermissionENUM } from '@kineticflux/shared-dto/enums/index';

// ------------------------------------------------------------------
// Mocks
// ------------------------------------------------------------------
const mutateAsync = vi.fn().mockResolvedValue({});
vi.mock('@/api/flows/useUpdateFlow', () => ({
  useUpdateFlow: () => ({ mutateAsync, isPending: false }),
}));

const deleteMutateAsync = vi.fn().mockResolvedValue(undefined);
let deleteIsPending = false;
vi.mock('@/api/flows/useDeleteFlow', () => ({
  useDeleteFlow: () => ({ mutateAsync: deleteMutateAsync, isPending: deleteIsPending }),
}));

const push = vi.fn();
vi.mock('@/stores/alertStore', () => ({
  useAlertStore: (selector: (s: { push: typeof push }) => unknown) => selector({ push }),
}));

// authStore mock — supports dynamic permission control
type AuthState = {
  hasPermission: (orgId: string | null, perm: PermissionENUM) => boolean;
};
let mockHasPermission = vi.fn().mockReturnValue(false);
vi.mock('@/auth/authStore', () => ({
  useAuthStore: <T,>(sel: (s: AuthState) => T) =>
    sel({ hasPermission: mockHasPermission }),
}));

// AUTODIAG Task 8 — assist-config availability signal for the settings hint.
// Defaults to "available" so the pre-existing failure-contact tests (which
// don't care about this hint) never see it.
let mockAssistAvailability: { available: boolean; reason: string | null } = {
  available: true,
  reason: null,
};
vi.mock('@/hooks/useAssistAvailability', () => ({
  // Automatic diagnosis runs on the key of the organization, never on a personal one (web-908-06).
  useAssistAvailability: (_orgId: string, purpose?: string) => (purpose === 'org' ? mockAssistAvailability : { available: !mockAssistAvailability.available, reason: null }),
}));

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------
function renderTab(
  initial: string | null = null,
  flowName = 'My Flow',
  autoDiagnose: { enabled?: boolean; cooldownHours?: number } = {},
) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={qc}>
        <SettingsTab
          organizationId="org-1"
          flowId="flow-1"
          flowName={flowName}
          flowFailureContact={initial}
          autoDiagnoseEnabled={autoDiagnose.enabled ?? false}
          autoDiagnoseCooldownHours={autoDiagnose.cooldownHours ?? 1}
        />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

// ------------------------------------------------------------------
// Tests — existing failure-contact behaviour
// ------------------------------------------------------------------
describe('SettingsTab', () => {
  beforeEach(() => {
    mutateAsync.mockClear();
    push.mockClear();
    deleteMutateAsync.mockClear();
    mockHasPermission = vi.fn().mockReturnValue(false);
    deleteIsPending = false;
  });

  it('shows initial contact email', () => {
    renderTab('foo@bar.com');
    expect(screen.getByDisplayValue('foo@bar.com')).toBeInTheDocument();
  });

  it('rejects invalid email and pushes error alert', async () => {
    const user = userEvent.setup();
    renderTab();
    await user.type(screen.getByLabelText(/failure-notification recipient/i), 'not-an-email');
    await user.click(screen.getByRole('button', { name: /^save$/i }));
    expect(mutateAsync).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error' }));
  });

  it('saves trimmed email and pushes success alert', async () => {
    const user = userEvent.setup();
    renderTab();
    await user.type(screen.getByLabelText(/failure-notification recipient/i), '  ops@x.com  ');
    await user.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith({ flowFailureContact: 'ops@x.com' }),
    );
    expect(push).toHaveBeenCalledWith(expect.objectContaining({ variant: 'success' }));
  });

  it('saves null when cleared', async () => {
    const user = userEvent.setup();
    renderTab('old@x.com');
    await user.clear(screen.getByLabelText(/failure-notification recipient/i));
    await user.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith({ flowFailureContact: null }),
    );
  });

  it('does not overwrite in-progress edits when the prop changes after mount', async () => {
    const user = userEvent.setup();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { rerender } = render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <SettingsTab
            organizationId="org-1"
            flowId="flow-1"
            flowName="F"
            flowFailureContact="old@x.com"
            autoDiagnoseEnabled={false}
            autoDiagnoseCooldownHours={1}
          />
        </QueryClientProvider>
      </MemoryRouter>,
    );
    const input = screen.getByDisplayValue('old@x.com');
    await user.clear(input);
    await user.type(input, 'mid-edit@x.com');

    rerender(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <SettingsTab
            organizationId="org-1"
            flowId="flow-1"
            flowName="F"
            flowFailureContact="server@x.com"
            autoDiagnoseEnabled={false}
            autoDiagnoseCooldownHours={1}
          />
        </QueryClientProvider>
      </MemoryRouter>,
    );

    expect(screen.getByDisplayValue('mid-edit@x.com')).toBeInTheDocument();
  });
});

// ------------------------------------------------------------------
// Tests — danger zone visibility by permission
// ------------------------------------------------------------------
describe('SettingsTab — danger zone', () => {
  beforeEach(() => {
    mutateAsync.mockClear();
    push.mockClear();
    deleteMutateAsync.mockClear();
    deleteIsPending = false;
  });

  it('shows the Delete flow button when caller has FLOW_DELETE', () => {
    mockHasPermission = vi.fn().mockReturnValue(true);
    renderTab(null, 'My Flow');
    expect(screen.getByRole('button', { name: /delete flow/i })).toBeInTheDocument();
  });

  it('hides the Delete flow button when caller lacks FLOW_DELETE', () => {
    mockHasPermission = vi.fn().mockReturnValue(false);
    renderTab(null, 'My Flow');
    expect(screen.queryByRole('button', { name: /delete flow/i })).not.toBeInTheDocument();
  });

  it('opens DeleteFlowDialog when the Delete flow button is clicked', async () => {
    mockHasPermission = vi.fn().mockReturnValue(true);
    const user = userEvent.setup();
    renderTab(null, 'My Flow');
    await user.click(screen.getByRole('button', { name: /delete flow/i }));
    // Dialog title contains the flow name
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

// ------------------------------------------------------------------
// Tests — auto-diagnose opt-in controls (AUTODIAG Task 8)
// ------------------------------------------------------------------
describe('SettingsTab — auto-diagnose', () => {
  beforeEach(() => {
    mutateAsync.mockClear();
    push.mockClear();
    mockAssistAvailability = { available: true, reason: null };
  });

  it('renders the toggle and cooldown select reflecting the current flow values', () => {
    renderTab(null, 'My Flow', { enabled: true, cooldownHours: 6 });
    expect(screen.getByRole('switch', { name: /auto-diagnose/i })).toBeChecked();
    expect(screen.getByRole('combobox', { name: /cooldown/i })).toHaveValue('6');
  });

  it('reflects a disabled/1h flow as unchecked with the 1h option selected', () => {
    renderTab(null, 'My Flow', { enabled: false, cooldownHours: 1 });
    expect(screen.getByRole('switch', { name: /auto-diagnose/i })).not.toBeChecked();
    expect(screen.getByRole('combobox', { name: /cooldown/i })).toHaveValue('1');
  });

  it('the cooldown select offers exactly 1/6/24 hour options', () => {
    renderTab(null, 'My Flow');
    const select = screen.getByRole('combobox', { name: /cooldown/i });
    const values = within(select).getAllByRole('option').map((o) => (o as HTMLOptionElement).value);
    expect(values).toEqual(['1', '6', '24']);
  });

  it('shows explicit flux-credit copy near the toggle', () => {
    renderTab(null, 'My Flow');
    expect(screen.getByText(/flux credit/i)).toBeInTheDocument();
  });

  it('shows the static "identical repeat failures are never re-diagnosed" note', () => {
    renderTab(null, 'My Flow');
    expect(screen.getByText(/never re-diagnosed/i)).toBeInTheDocument();
  });

  it('saves autoDiagnoseEnabled + autoDiagnoseCooldownHours via useUpdateFlow on Save', async () => {
    const user = userEvent.setup();
    renderTab(null, 'My Flow', { enabled: false, cooldownHours: 1 });

    await user.click(screen.getByRole('switch', { name: /auto-diagnose/i }));
    await user.selectOptions(screen.getByRole('combobox', { name: /cooldown/i }), '24');
    await user.click(screen.getByRole('button', { name: /^save$/i }));

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ autoDiagnoseEnabled: true, autoDiagnoseCooldownHours: 24 }),
      ),
    );
  });

  it('omits both auto-diagnose fields from the PATCH when the user never touched them', async () => {
    const user = userEvent.setup();
    // Seeded ON/6h — a save driven only by the failure-contact field must not
    // echo these back (the seed can be a load-race/stale-cache default).
    renderTab(null, 'My Flow', { enabled: true, cooldownHours: 6 });

    await user.type(screen.getByLabelText(/failure-notification recipient/i), 'ops@x.com');
    await user.click(screen.getByRole('button', { name: /^save$/i }));

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith({ flowFailureContact: 'ops@x.com' }),
    );
  });

  it('includes only autoDiagnoseEnabled when just the toggle changed', async () => {
    const user = userEvent.setup();
    renderTab(null, 'My Flow', { enabled: false, cooldownHours: 1 });

    await user.click(screen.getByRole('switch', { name: /auto-diagnose/i }));
    await user.click(screen.getByRole('button', { name: /^save$/i }));

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith({
        flowFailureContact: null,
        autoDiagnoseEnabled: true,
      }),
    );
  });

  it('includes only autoDiagnoseCooldownHours when just the cooldown changed', async () => {
    const user = userEvent.setup();
    renderTab(null, 'My Flow', { enabled: true, cooldownHours: 1 });

    await user.selectOptions(screen.getByRole('combobox', { name: /cooldown/i }), '24');
    await user.click(screen.getByRole('button', { name: /^save$/i }));

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith({
        flowFailureContact: null,
        autoDiagnoseCooldownHours: 24,
      }),
    );
  });

  it('saves a value that is put back after a save (web-047-03)', async () => {
    const user = userEvent.setup();
    renderTab(null, 'My Flow', { enabled: false, cooldownHours: 1 });
    const toggle = screen.getByRole('switch', { name: /auto-diagnose/i });
    await user.click(toggle);
    await user.click(screen.getByRole('button', { name: /^save$/i }));
    await user.click(toggle);
    await user.click(screen.getByRole('button', { name: /^save$/i }));
    expect(mutateAsync.mock.calls.map(([body]) => (body as { autoDiagnoseEnabled?: boolean }).autoDiagnoseEnabled)).toEqual([true, false]);
  });

  it('omits autoDiagnoseEnabled when the toggle is returned to its seeded value', async () => {
    const user = userEvent.setup();
    renderTab(null, 'My Flow', { enabled: true, cooldownHours: 6 });

    const toggle = screen.getByRole('switch', { name: /auto-diagnose/i });
    await user.click(toggle);
    await user.click(toggle);
    await user.click(screen.getByRole('button', { name: /^save$/i }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ flowFailureContact: null }));
  });

  it('shows a hint when org Assist config is unavailable', () => {
    mockAssistAvailability = { available: false, reason: 'org_not_configured' };
    renderTab(null, 'My Flow');
    expect(screen.getByText(/assist isn't configured/i)).toBeInTheDocument();
  });

  it('does not show the Assist-unavailable hint when Assist is available', () => {
    mockAssistAvailability = { available: true, reason: null };
    renderTab(null, 'My Flow');
    expect(screen.queryByText(/assist isn't configured/i)).not.toBeInTheDocument();
  });
});
