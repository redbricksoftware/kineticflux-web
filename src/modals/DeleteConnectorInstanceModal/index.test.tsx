import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { DependentFlowDTO } from '@/api/dependency-graph';
import type { PermissionENUM } from '@kineticflux/shared-dto/enums/permission.enum';
import { makeAxiosError } from '@/test/makeAxiosError';
import { DeleteConnectorInstanceModal } from './index';

// ── Module mocks ──────────────────────────────────────────────────────────────

let mockDependents: DependentFlowDTO[] | undefined = [];
const mockRefetch = vi.fn();
let mockIsLoading = false;

vi.mock('@/api/dependency-graph/useDependents', () => ({
  useConnectorInstanceDependents: () => ({
    data: mockDependents,
    isLoading: mockIsLoading,
    isError: !mockIsLoading && mockDependents === undefined,
    refetch: mockRefetch,
  }),
}));

const mockMutate = vi.fn();
let mockIsPending = false;

vi.mock('@/api/connectors/useDeleteConnectorInstance', () => ({
  useDeleteConnectorInstance: () => ({
    mutate: mockMutate,
    isPending: mockIsPending,
  }),
}));

// ── Auth store mock ───────────────────────────────────────────────────────────

type UserPermEntry = { organizationId: string | null; permissions: PermissionENUM[] };
const authCtx = {
  userPermissions: [] as UserPermEntry[],
  hasPermission(orgId: string | null, perm: PermissionENUM): boolean {
    return authCtx.userPermissions.some(
      (e) => (e.organizationId === orgId || e.organizationId === null) && e.permissions.includes(perm),
    );
  },
};

vi.mock('@/auth/authStore', () => ({
  useAuthStore: (sel: (s: { hasPermission: typeof authCtx.hasPermission }) => unknown) =>
    sel({ hasPermission: (orgId: string | null, perm: PermissionENUM) => authCtx.hasPermission(orgId, perm) }),
}));

const mockPush = vi.fn();
vi.mock('@/stores/alertStore', () => ({
  useAlertStore: (sel: (s: { push: ReturnType<typeof vi.fn> }) => unknown) =>
    sel({ push: mockPush }),
}));

// ── Helpers ───────────────────────────────────────────────────────────────────

const ORG_ID = 'org-1';
const INSTANCE = { connectorInstanceId: 'ci-1', name: 'Production Slack' };

function makeDependent(overrides: Partial<DependentFlowDTO> = {}): DependentFlowDTO {
  return {
    flowId: 'flow-abc',
    vertexId: 'v-1',
    componentName: 'HttpRequest',
    inputName: 'auth',
    ...overrides,
  };
}

function renderModal(props: Partial<React.ComponentProps<typeof DeleteConnectorInstanceModal>> = {}) {
  const baseProps: React.ComponentProps<typeof DeleteConnectorInstanceModal> = {
    open: true,
    onClose: vi.fn(),
    orgId: ORG_ID,
    instance: INSTANCE,
    ...props,
  };
  return render(
    <MemoryRouter>
      <DeleteConnectorInstanceModal {...baseProps} />
    </MemoryRouter>,
  );
}

function setNonAdmin() {
  authCtx.userPermissions = [];
}

function setAdmin() {
  authCtx.userPermissions = [
    {
      organizationId: ORG_ID,
      permissions: ['ORG_DEPENDENCY_GRAPH_ADMIN'] as unknown as PermissionENUM[],
    },
  ];
}

// ── Tests ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
  mockDependents = [];
  mockIsLoading = false;
  mockIsPending = false;
  authCtx.userPermissions = [];
  mockPush.mockClear();
});

describe('DeleteConnectorInstanceModal', () => {
  describe('Branch 0 — loading state', () => {
    it('renders a spinner while the dependents query is loading', () => {
      mockIsLoading = true;
      mockDependents = [];
      renderModal();
      const spinner = screen.getByLabelText(/loading/i);
      expect(spinner).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();
    });
  });

  describe('Branch 1 — no dependents', () => {
    beforeEach(() => {
      mockDependents = [];
    });

    it('shows standard confirm-delete UI', () => {
      renderModal();
      expect(screen.getByText(/delete connector/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^delete$/i })).toBeInTheDocument();
      expect(screen.queryByText(/cannot delete/i)).not.toBeInTheDocument();
    });

    it('calls mutation WITHOUT force when Delete is clicked', () => {
      renderModal();
      fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));
      expect(mockMutate).toHaveBeenCalledWith(
        { connectorInstanceId: INSTANCE.connectorInstanceId },
        expect.any(Object),
      );
      const [, callbacks] = mockMutate.mock.calls[0] as [unknown, { onSuccess?: () => void }];
      expect((callbacks as { force?: unknown }).force).toBeUndefined();
    });
  });

  describe('Branch 2 — dependents exist, user NOT admin', () => {
    beforeEach(() => {
      mockDependents = [makeDependent()];
      setNonAdmin();
    });

    it('shows blocked-state UI with the dependent list', () => {
      renderModal();
      expect(screen.getAllByText(/cannot delete/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText(/flow\(s\) still depend/i)).toBeInTheDocument();
    });

    it('lists dependents as links', () => {
      const dep = makeDependent({ flowId: 'flow-xyz', componentName: 'SlackPost' });
      mockDependents = [dep];
      renderModal();
      const link = screen.getByRole('link');
      expect(link).toBeInTheDocument();
      expect(link).toHaveAttribute('href', '/flows/flow-xyz');
    });

    it('shows only a Close button — no Delete', () => {
      renderModal();
      // The Dialog renders an X close button AND our explicit "Close" button in the footer.
      // Verify at least one "Close" button is present and no destructive actions are available.
      const closeButtons = screen.getAllByRole('button', { name: /close/i });
      expect(closeButtons.length).toBeGreaterThanOrEqual(1);
      expect(screen.queryByRole('button', { name: /^delete$/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /force delete/i })).not.toBeInTheDocument();
    });
  });

  describe('Branch 3 — dependents exist, user IS admin', () => {
    beforeEach(() => {
      mockDependents = [makeDependent()];
      setAdmin();
    });

    it('shows type-to-confirm input', () => {
      renderModal();
      expect(screen.getByLabelText(/type the name to confirm/i)).toBeInTheDocument();
    });

    it('force button is disabled until typedName matches instance.name', () => {
      renderModal();
      const btn = screen.getByRole('button', { name: /force delete/i });
      expect(btn).toBeDisabled();
    });

    it('force button remains disabled with a partial name', () => {
      renderModal();
      const input = screen.getByLabelText(/type the name to confirm/i);
      fireEvent.change(input, { target: { value: 'Production' } });
      const btn = screen.getByRole('button', { name: /force delete/i });
      expect(btn).toBeDisabled();
    });

    it('force button becomes enabled when name matches exactly', () => {
      renderModal();
      const input = screen.getByLabelText(/type the name to confirm/i);
      fireEvent.change(input, { target: { value: INSTANCE.name } });
      const btn = screen.getByRole('button', { name: /force delete/i });
      expect(btn).not.toBeDisabled();
    });

    it('calls mutation WITH force=true when Force Delete is clicked after typing correct name', () => {
      renderModal();
      const input = screen.getByLabelText(/type the name to confirm/i);
      fireEvent.change(input, { target: { value: INSTANCE.name } });
      const btn = screen.getByRole('button', { name: /force delete/i });
      fireEvent.click(btn);
      expect(mockMutate).toHaveBeenCalledWith(
        { connectorInstanceId: INSTANCE.connectorInstanceId, force: true },
        expect.any(Object),
      );
    });
  });

  describe('the check for flows failed (web-028-06)', () => {
    it('says so and offers to check again, instead of implying that there are none', () => {
      mockDependents = undefined;
      renderModal();

      expect(screen.getByRole('alert')).toHaveTextContent(/could not check/i);
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
      expect(mockRefetch).toHaveBeenCalledTimes(1);
    });

    it('shows no alert for a refusal that names the flows: the dialog lists them', () => {
      mockDependents = [];
      renderModal();
      fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));
      const [, callbacks] = mockMutate.mock.calls[0] as [unknown, { onError: (e: unknown) => void }];
      callbacks.onError(makeAxiosError(409, { code: 'DEPENDENT_FLOWS_EXIST', dependentFlows: [makeDependent()] }));

      expect(mockPush).not.toHaveBeenCalled();
    });
  });

  describe('Error path — onError shows refusal inline inside the dialog', () => {
    it('shows referencing flows inline without "disable it" or a toast on 409 CONNECTOR_INSTANCE_IN_USE', () => {
      mockDependents = [];
      renderModal();
      fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));
      const [, callbacks] = mockMutate.mock.calls[0] as [unknown, { onError: (e: unknown) => void }];
      act(() => {
        callbacks.onError(
          makeAxiosError(409, {
            code: 'CONNECTOR_INSTANCE_IN_USE',
            message: 'Connector instance is still referenced by 1 flow(s); disable it or remove the references first.',
            flows: [{ flowId: 'flow-draft-1', flowName: 'Customer Sync Draft', vertexNames: ['HTTP Request'] }],
          }),
        );
      });

      expect(mockPush).not.toHaveBeenCalled();
      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent(/still used by 1 flow/i);
      expect(alert).not.toHaveTextContent(/disable it/i);
      const flowLink = within(alert).getByRole('link', { name: 'Customer Sync Draft' });
      expect(flowLink).toHaveAttribute('href', '/flows/flow-draft-1');
    });

    it('shows a generic error inline inside the dialog when standard delete fails', () => {
      mockDependents = [];
      renderModal();
      fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));
      const [, callbacks] = mockMutate.mock.calls[0] as [unknown, { onError: (e: unknown) => void }];
      act(() => {
        callbacks.onError(new Error('network failure'));
      });

      expect(mockPush).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    it('shows a generic error inline inside the dialog when force delete fails', () => {
      mockDependents = [makeDependent()];
      setAdmin();
      renderModal();
      const input = screen.getByLabelText(/type the name to confirm/i);
      fireEvent.change(input, { target: { value: INSTANCE.name } });
      fireEvent.click(screen.getByRole('button', { name: /force delete/i }));
      const [, callbacks] = mockMutate.mock.calls[0] as [unknown, { onError: (e: unknown) => void }];
      act(() => {
        callbacks.onError(new Error('server error'));
      });

      expect(mockPush).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });
  });
});
