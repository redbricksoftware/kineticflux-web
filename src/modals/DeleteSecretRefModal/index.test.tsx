import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { DependentFlowDTO } from '@/api/dependency-graph';
import type { PermissionENUM } from '@kineticflux/shared-dto/enums/permission.enum';
import { makeAxiosError } from '@/test/makeAxiosError';
import { DeleteSecretRefModal } from './index';

// ── Module mocks ──────────────────────────────────────────────────────────────

let mockDependents: DependentFlowDTO[] | undefined = [];
const mockRefetch = vi.fn();
let mockIsLoading = false;

vi.mock('@/api/dependency-graph/useDependents', () => ({
  useSecretRefDependents: () => ({
    data: mockDependents,
    isLoading: mockIsLoading,
    isError: !mockIsLoading && mockDependents === undefined,
    refetch: mockRefetch,
  }),
}));

const mockMutate = vi.fn();
let mockIsPending = false;

vi.mock('@/api/secret-refs/useSecretRefs', () => ({
  useDeleteSecretRef: () => ({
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
const TARGET = { secretRefId: 'sr-1', name: 'stripe-api-key' };

function makeDependent(overrides: Partial<DependentFlowDTO> = {}): DependentFlowDTO {
  return {
    flowId: 'flow-abc',
    vertexId: 'v-1',
    componentName: 'HttpRequest',
    inputName: 'auth',
    ...overrides,
  };
}

function renderModal(props: Partial<React.ComponentProps<typeof DeleteSecretRefModal>> = {}) {
  const baseProps: React.ComponentProps<typeof DeleteSecretRefModal> = {
    open: true,
    onClose: vi.fn(),
    orgId: ORG_ID,
    target: TARGET,
    ...props,
  };
  return render(
    <MemoryRouter>
      <DeleteSecretRefModal {...baseProps} />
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

describe('DeleteSecretRefModal', () => {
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
      expect(screen.getByRole('button', { name: /^delete$/i })).toBeInTheDocument();
      expect(screen.queryByText(/cannot delete/i)).not.toBeInTheDocument();
    });

    it('calls mutation WITHOUT force when Delete is clicked', () => {
      renderModal();
      fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));
      expect(mockMutate).toHaveBeenCalledWith(
        { secretRefId: TARGET.secretRefId },
        expect.any(Object),
      );
      const [vars] = mockMutate.mock.calls[0] as [{ secretRefId: string; force?: boolean }];
      expect(vars.force).toBeUndefined();
    });

    it('Delete button is disabled while mutation is pending', () => {
      mockIsPending = true;
      renderModal();
      const btn = screen.getByRole('button', { name: /deleting/i });
      expect(btn).toBeDisabled();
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

    it('force button is disabled until typedName matches target.name', () => {
      renderModal();
      const btn = screen.getByRole('button', { name: /force delete/i });
      expect(btn).toBeDisabled();
    });

    it('force button remains disabled with a partial name', () => {
      renderModal();
      const input = screen.getByLabelText(/type the name to confirm/i);
      fireEvent.change(input, { target: { value: 'stripe' } });
      const btn = screen.getByRole('button', { name: /force delete/i });
      expect(btn).toBeDisabled();
    });

    it('force button becomes enabled when name matches exactly', () => {
      renderModal();
      const input = screen.getByLabelText(/type the name to confirm/i);
      fireEvent.change(input, { target: { value: TARGET.name } });
      const btn = screen.getByRole('button', { name: /force delete/i });
      expect(btn).not.toBeDisabled();
    });

    it('calls mutation WITH force=true when Force Delete is clicked after typing correct name', () => {
      renderModal();
      const input = screen.getByLabelText(/type the name to confirm/i);
      fireEvent.change(input, { target: { value: TARGET.name } });
      const btn = screen.getByRole('button', { name: /force delete/i });
      fireEvent.click(btn);
      expect(mockMutate).toHaveBeenCalledWith(
        { secretRefId: TARGET.secretRefId, force: true },
        expect.any(Object),
      );
    });

    it('shows multiple dependents in the list', () => {
      mockDependents = [
        makeDependent({ flowId: 'flow-1', vertexId: 'v-1', componentName: 'SlackPost' }),
        makeDependent({ flowId: 'flow-2', vertexId: 'v-2', componentName: 'SendEmail' }),
      ];
      renderModal();
      const links = screen.getAllByRole('link');
      expect(links).toHaveLength(2);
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

  describe('Error path — onError surfaces an alert', () => {
    it('pushes an error alert when standard delete mutation fails', () => {
      mockDependents = [];
      renderModal();
      fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));
      const [, callbacks] = mockMutate.mock.calls[0] as [unknown, { onError: (e: unknown) => void }];
      callbacks.onError(new Error('network failure'));
      expect(mockPush).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'error' }),
      );
    });

    it('says in words of its own that something still uses the secret (svc-934-01)', () => {
      renderModal();
      fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));
      const [, callbacks] = mockMutate.mock.calls[0] as [unknown, { onError: (e: unknown) => void }];
      act(() => {
        callbacks.onError(makeAxiosError(409, { code: 'SECRET_IN_USE', message: 'raw' }));
      });
      expect(mockPush).toHaveBeenCalledWith({ variant: 'error', title: expect.stringMatching(/still in use by a connection/i) });
      expect(screen.getByRole('alert')).toHaveTextContent(/still in use by a connection/i);
    });

    it('shows platform purpose in the confirm description and a tailored 409 refusal inside the dialog', () => {
      renderModal({
        target: {
          secretRefId: 'sr-webhook',
          name: 'webhook-signing-01a2cd18-02e4-7fca-827f-74928dd4d48f-1',
          purpose: 'webhookSigning',
        },
      });
      expect(screen.getByText(/created by the platform/i)).toHaveTextContent(/signing key for a flow webhook trigger/i);

      fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));
      const [, callbacks] = mockMutate.mock.calls[0] as [unknown, { onError: (e: unknown) => void }];
      act(() => {
        callbacks.onError(makeAxiosError(409, { code: 'SECRET_IN_USE', message: 'raw' }));
      });

      const refusal = screen.getByRole('alert');
      expect(refusal).toHaveTextContent(/still used by a flow's webhook trigger/i);
      expect(mockPush).toHaveBeenCalledWith({ variant: 'error', title: refusal.textContent });
    });

    it('pushes an error alert when force delete mutation fails', () => {
      mockDependents = [makeDependent()];
      setAdmin();
      renderModal();
      const input = screen.getByLabelText(/type the name to confirm/i);
      fireEvent.change(input, { target: { value: TARGET.name } });
      fireEvent.click(screen.getByRole('button', { name: /force delete/i }));
      const [, callbacks] = mockMutate.mock.calls[0] as [unknown, { onError: (e: unknown) => void }];
      callbacks.onError(new Error('server error'));
      expect(mockPush).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'error' }),
      );
    });
  });
});
