import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { SettingsTab } from '../tabs/SettingsTab';
import type { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';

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

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------
function renderTab(initial: string | null = null, flowName = 'My Flow') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={qc}>
        <SettingsTab
          organizationId="org-1"
          flowId="flow-1"
          flowName={flowName}
          flowFailureContact={initial}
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
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ flowFailureContact: 'ops@x.com' }));
    expect(push).toHaveBeenCalledWith(expect.objectContaining({ variant: 'success' }));
  });

  it('saves null when cleared', async () => {
    const user = userEvent.setup();
    renderTab('old@x.com');
    await user.clear(screen.getByLabelText(/failure-notification recipient/i));
    await user.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ flowFailureContact: null }));
  });

  it('does not overwrite in-progress edits when the prop changes after mount', async () => {
    const user = userEvent.setup();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { rerender } = render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <SettingsTab organizationId="org-1" flowId="flow-1" flowName="F" flowFailureContact="old@x.com" />
        </QueryClientProvider>
      </MemoryRouter>,
    );
    const input = screen.getByDisplayValue('old@x.com');
    await user.clear(input);
    await user.type(input, 'mid-edit@x.com');

    rerender(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <SettingsTab organizationId="org-1" flowId="flow-1" flowName="F" flowFailureContact="server@x.com" />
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
