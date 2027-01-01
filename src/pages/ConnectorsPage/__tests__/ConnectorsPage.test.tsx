import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { ConnectorEnvironmentENUM } from '@kineticflux/shared-dto/enums/index';
import type { ConnectorInstanceRowDTO } from '@/api/connectors';
import type { CatalogConnectorDTO } from '@/api/connectors';

// ── API client mock ───────────────────────────────────────────────────────────

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

// ── Hooks mocks ───────────────────────────────────────────────────────────────

let mockInstances: ConnectorInstanceRowDTO[] = [];
let mockInstancesLoading = false;
let mockInstancesError = false;

let mockCatalog: CatalogConnectorDTO[] = [];
let mockCatalogLoading = false;

vi.mock('@/api/connectors/useConnectorInstances', () => ({
  useConnectorInstances: () => ({
    data: mockInstancesError ? undefined : mockInstances,
    isLoading: mockInstancesLoading,
    isError: mockInstancesError,
  }),
  connectorInstancesQueryKey: (orgId: string) => ['connectors', 'instances', orgId],
}));

vi.mock('@/api/connectors/useCatalog', () => ({
  useCatalog: () => ({
    data: mockCatalog,
    isLoading: mockCatalogLoading,
  }),
  catalogQueryKey: () => ['connectors', 'catalog'],
}));

vi.mock('@/api/connectors/useCreateConnectorInstance', () => ({
  useCreateConnectorInstance: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
  }),
}));

vi.mock('@/api/connectors/useUpdateConnectorInstance', () => ({
  useUpdateConnectorInstance: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
  }),
}));

vi.mock('@/api/connectors/useDeleteConnectorInstance', () => ({
  useDeleteConnectorInstance: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
  }),
}));

vi.mock('@/api/secret-refs/useSecretRefs', () => ({
  useSecretRefs: () => ({ data: [], isLoading: false }),
}));

// ── Auth store mock ───────────────────────────────────────────────────────────

type UserPermEntry = { organizationId: string | null; permissions: PermissionENUM[] };
const authState: {
  userPermissions: UserPermEntry[];
  hasPermission: (orgId: string | null, perm: PermissionENUM) => boolean;
} = {
  userPermissions: [
    { organizationId: 'org-1', permissions: ['FLOW_READ', 'CONNECTOR_MANAGE'] as unknown as PermissionENUM[] },
  ],
  hasPermission(orgId, perm) {
    return authState.userPermissions.some(
      (e) =>
        (e.organizationId === null || e.organizationId === orgId) &&
        (e.permissions as string[]).includes(perm as string),
    );
  },
};

vi.mock('@/auth/authStore', () => ({
  useAuthStore: <T,>(sel: (s: typeof authState) => T) => sel(authState),
  __setPermissions: (perms: string[]) => {
    authState.userPermissions = [
      { organizationId: 'org-1', permissions: perms as unknown as PermissionENUM[] },
    ];
  },
}));

import * as authMock from '@/auth/authStore';
const setPermissions = (perms: string[]) =>
  (authMock as unknown as { __setPermissions: (p: string[]) => void }).__setPermissions(perms);

// ── Component under test ──────────────────────────────────────────────────────

import { ConnectorsPage } from '../ConnectorsPage';

// ── Fixtures ──────────────────────────────────────────────────────────────────

function makeInstance(overrides: Partial<ConnectorInstanceRowDTO> = {}): ConnectorInstanceRowDTO {
  return {
    connectorInstanceId: 'ci-1',
    organizationId: 'org-1',
    connectorId: 'conn-1',
    connectorVendor: 'slack',
    connectorDisplayName: 'Slack',
    connectorIcon: null,
    connectorStatus: 'GA' as ConnectorInstanceRowDTO['connectorStatus'],
    connectorAllowedAuthTypes: ['BOT_TOKEN' as ConnectorInstanceRowDTO['connectorAllowedAuthTypes'][0]],
    name: 'Production Slack',
    secretRefId: null,
    authType: null,
    enabled: true,
    lastUsedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    createdBy: null,
    environment: ConnectorEnvironmentENUM.PRODUCTION,
    lastTestStatus: null,
    lastTestedAt: null,
    metadata: null,
    ...overrides,
  };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeQC() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function renderPage() {
  return render(
    <QueryClientProvider client={makeQC()}>
      <MemoryRouter initialEntries={['/organizations/org-1/settings/connectors']}>
        <Routes>
          <Route path="/organizations/:orgId/settings/connectors" element={<ConnectorsPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('ConnectorsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockInstances = [];
    mockInstancesLoading = false;
    mockInstancesError = false;
    mockCatalog = [];
    mockCatalogLoading = false;
    setPermissions(['FLOW_READ', 'CONNECTOR_MANAGE']);
  });

  it('shows loading state while data is fetching', () => {
    mockInstancesLoading = true;
    renderPage();
    expect(screen.getByText(/loading/i)).toBeInTheDocument();
  });

  it('says which connections need a new sign-in, or soon will (svc-1030-02)', () => {
    mockInstances = [
      makeInstance({ connectorInstanceId: 'a', name: 'A', metadata: { signInRefusedAt: '2026-01-01T00:00:00Z' } }),
      makeInstance({ connectorInstanceId: 'b', name: 'B', metadata: { oauthAccountId: 'x', signInEndsAt: new Date(Date.now() + 86_400_000).toISOString() } }),
      makeInstance({ connectorInstanceId: 'c', name: 'C' }),
    ];
    renderPage();
    const rowOf = (name: string) => screen.getByText(name).closest('tr')!;
    expect(rowOf('A')).toHaveTextContent('Sign in again');
    expect(rowOf('B')).toHaveTextContent(/Sign-in ends \d/);
    expect(rowOf('C')).not.toHaveTextContent(/sign.in/i);
  });

  it('shows error state when instances query fails', () => {
    mockInstancesError = true;
    renderPage();
    expect(screen.getByText(/failed to load connectors/i)).toBeInTheDocument();
  });

  it('shows empty state when no instances exist', () => {
    mockInstances = [];
    renderPage();
    expect(screen.getByText(/no connectors configured/i)).toBeInTheDocument();
  });

  it('renders instances in a table when they exist', () => {
    mockInstances = [
      makeInstance({ connectorInstanceId: 'ci-1', name: 'Production Slack' }),
      makeInstance({ connectorInstanceId: 'ci-2', name: 'Sandbox Slack' }),
    ];
    renderPage();
    expect(screen.getByText('Production Slack')).toBeInTheDocument();
    expect(screen.getByText('Sandbox Slack')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Actions' })).toHaveTextContent('Actions');
  });

  it('shows Add Connector button in the header when user has CONNECTOR_MANAGE', () => {
    // When there are instances, only the header button appears (no empty-state button)
    mockInstances = [makeInstance()];
    renderPage();
    const addButtons = screen.getAllByRole('button', { name: /add connector/i });
    expect(addButtons.length).toBeGreaterThanOrEqual(1);
  });

  it('hides Add Connector button when user lacks CONNECTOR_MANAGE', () => {
    setPermissions(['FLOW_READ']);
    renderPage();
    expect(screen.queryByRole('button', { name: /add connector/i })).not.toBeInTheDocument();
  });

  it('hides edit/delete buttons when user lacks CONNECTOR_MANAGE', () => {
    setPermissions(['FLOW_READ']);
    mockInstances = [makeInstance()];
    renderPage();
    expect(screen.queryByRole('button', { name: /edit/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();
  });

  it('shows edit and delete buttons when user has CONNECTOR_MANAGE', () => {
    mockInstances = [makeInstance({ name: 'Production Slack' })];
    renderPage();
    expect(screen.getByRole('button', { name: /edit Production Slack/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /delete Production Slack/i })).toBeInTheDocument();
  });

  it('shows page title', () => {
    renderPage();
    expect(screen.getByRole('heading', { name: /connectors/i })).toBeInTheDocument();
  });

  it('shows disabled badge for disabled instances', () => {
    mockInstances = [makeInstance({ enabled: false })];
    renderPage();
    expect(screen.getByText(/disabled/i)).toBeInTheDocument();
  });
});
