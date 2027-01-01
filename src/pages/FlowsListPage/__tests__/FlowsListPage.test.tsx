import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation, useSearchParams } from 'react-router';
import type * as ReactRouter from 'react-router';
import type { FlowRowDTO } from '@kineticflux/shared-dto/runs/flow.entity';
import type { OrgFlowDriftSummaryRow } from '@kineticflux/shared-dto/components/component-drift.dto';
import type { PermissionENUM } from '@kineticflux/shared-dto/enums/index';

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="location-search">{loc.search}</div>;
}

// ── Router mock ───────────────────────────────────────────────────────────────

const mockNavigate = vi.fn();
vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactRouter>();
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

// ── API client mock ───────────────────────────────────────────────────────────

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

// ── useListFlows mock ─────────────────────────────────────────────────────────

let mockRows: FlowRowDTO[] = [];
let mockIsLoading = false;
let mockError: Error | null = null;

vi.mock('@/api/flows/useListFlows', () => ({
  useListFlows: () => ({
    data: mockRows,
    isLoading: mockIsLoading,
    error: mockError,
  }),
}));

// ── useOrgFlowDriftSummary mock ───────────────────────────────────────────────

let mockDriftMap: Map<string, OrgFlowDriftSummaryRow> = new Map();

vi.mock('@/api/flows/useOrgFlowDriftSummary', () => ({
  useOrgFlowDriftSummary: () => ({
    data: mockDriftMap,
  }),
}));

// ── Auth store mock ───────────────────────────────────────────────────────────

type UserPermissionEntry = { organizationId: string | null; permissions: PermissionENUM[] };
const authState: {
  userPermissions: UserPermissionEntry[];
  hasPermission: (orgId: string | null, perm: PermissionENUM) => boolean;
} = {
  userPermissions: [
    {
      organizationId: 'org-1',
      permissions: ['FLOW_READ', 'FLOW_EDIT'] as unknown as PermissionENUM[],
    },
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
  // Platform-only membership (organizationId === null) — used to reproduce the
  // "no active org" case where useActiveOrgId resolves to '' for a super admin.
  __setPlatformOnlyPermissions: (perms: string[]) => {
    authState.userPermissions = [
      { organizationId: null, permissions: perms as unknown as PermissionENUM[] },
    ];
  },
}));

import * as authMock from '@/auth/authStore';
const setPermissions = (perms: string[]) =>
  (authMock as unknown as { __setPermissions: (p: string[]) => void }).__setPermissions(perms);
const setPlatformOnlyPermissions = (perms: string[]) =>
  (authMock as unknown as { __setPlatformOnlyPermissions: (p: string[]) => void }).__setPlatformOnlyPermissions(
    perms,
  );

// ── Component under test ──────────────────────────────────────────────────────

import { FlowsListPage } from '../FlowsListPage';

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeQC() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function renderPage() {
  return render(
    <QueryClientProvider client={makeQC()}>
      <MemoryRouter initialEntries={['/flows']}>
        <FlowsListPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const makeRow = (overrides: Partial<FlowRowDTO> = {}): FlowRowDTO => ({
  flowId: 'flow-1',
  organizationId: 'org-1',
  name: 'My Flow',
  description: null,
  icon: null,
  gradient: null,
  isActive: true,
  basedOnTemplateId: null,
  createdAt: null,
  updatedAt: null,
  componentIds: [],
  flowFailureContact: null,
  ...overrides,
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('FlowsListPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRows = [];
    mockIsLoading = false;
    mockError = null;
    mockDriftMap = new Map();
    setPermissions(['FLOW_READ', 'FLOW_EDIT']);
  });

  // 1. Empty state
  it('shows empty state message when list is empty', () => {
    mockRows = [];
    renderPage();
    expect(screen.getByText(/no flows yet/i)).toBeInTheDocument();
  });

  // 2. Renders rows in server order
  it('renders rows in the order returned by useListFlows', () => {
    mockRows = [
      makeRow({ flowId: 'flow-1', name: 'Alpha Flow' }),
      makeRow({ flowId: 'flow-2', name: 'Beta Flow' }),
    ];
    renderPage();
    expect(screen.getByTestId('flow-row-flow-1')).toBeInTheDocument();
    expect(screen.getByTestId('flow-row-flow-2')).toBeInTheDocument();

    const rows = screen.getAllByRole('button');
    const flowRowButtons = rows.filter((el) =>
      el.getAttribute('data-testid')?.startsWith('flow-row-'),
    );
    expect(flowRowButtons[0]).toHaveAttribute('data-testid', 'flow-row-flow-1');
    expect(flowRowButtons[1]).toHaveAttribute('data-testid', 'flow-row-flow-2');
  });

  // 3. Search filters by name
  it('filters visible rows when the user types in the search input', () => {
    mockRows = [
      makeRow({ flowId: 'flow-1', name: 'Alpha Flow' }),
      makeRow({ flowId: 'flow-2', name: 'Beta Flow' }),
    ];
    renderPage();

    const searchInput = screen.getByPlaceholderText(/search flows/i);
    fireEvent.change(searchInput, { target: { value: 'alpha' } });

    expect(screen.getByTestId('flow-row-flow-1')).toBeInTheDocument();
    expect(screen.queryByTestId('flow-row-flow-2')).not.toBeInTheDocument();
  });

  it('shows an empty-search state with a Clear button when filters hide existing flows', () => {
    mockRows = [
      makeRow({ flowId: 'flow-1', name: 'Alpha Flow' }),
    ];
    renderPage();

    const searchInput = screen.getByPlaceholderText(/search flows/i);
    fireEvent.change(searchInput, { target: { value: 'does-not-exist' } });

    expect(screen.getByText('No flows match your search')).toBeInTheDocument();
    expect(screen.queryByText(/no flows yet/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /clear/i }));
    expect(screen.getByTestId('flow-row-flow-1')).toBeInTheDocument();
  });

  // 4. Show disabled toggle
  it('hides disabled rows by default and shows them when toggle is checked', () => {
    mockRows = [
      makeRow({ flowId: 'flow-active', name: 'Active Flow', isActive: true }),
      makeRow({ flowId: 'flow-disabled', name: 'Disabled Flow', isActive: false }),
    ];
    renderPage();

    // disabled row hidden by default
    expect(screen.getByTestId('flow-row-flow-active')).toBeInTheDocument();
    expect(screen.queryByTestId('flow-row-flow-disabled')).not.toBeInTheDocument();

    // toggle to show disabled
    const toggle = screen.getByRole('checkbox', { name: /show disabled/i });
    fireEvent.click(toggle);

    expect(screen.getByTestId('flow-row-flow-active')).toBeInTheDocument();
    expect(screen.getByTestId('flow-row-flow-disabled')).toBeInTheDocument();
  });

  // WEB-BUG-021: dashboard ConnectorStatusRow deep-links to /flows?connector=<vendor>,
  // but this page never read that param — the click landed on the unfiltered
  // list. componentId is `${vendor}.${name}` (flow-JSON-stable), so the filter
  // is derivable client-side from FlowRowDTO.componentIds with no backend change.
  it('filters visible rows by connector vendor when navigated with ?connector=<vendor>', () => {
    mockRows = [
      makeRow({ flowId: 'flow-slack', name: 'Slack Flow', componentIds: ['slack.postMessage', 'system.if'] }),
      makeRow({ flowId: 'flow-stripe', name: 'Stripe Flow', componentIds: ['stripe.createCharge'] }),
    ];
    render(
      <QueryClientProvider client={makeQC()}>
        <MemoryRouter initialEntries={['/flows?connector=slack']}>
          <FlowsListPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(screen.getByTestId('flow-row-flow-slack')).toBeInTheDocument();
    expect(screen.queryByTestId('flow-row-flow-stripe')).not.toBeInTheDocument();
  });

  // Loading state
  it('shows loading text while query is loading', () => {
    mockIsLoading = true;
    mockRows = [];
    renderPage();
    expect(screen.getByText(/loading/i)).toBeInTheDocument();
  });

  // Error state
  it('shows error alert when query errors', () => {
    mockError = new Error('Network error');
    mockRows = [];
    renderPage();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/failed to load flows/i);
  });

  // New Flow button visibility
  it('shows New Flow button when user has FLOW_EDIT', () => {
    renderPage();
    expect(screen.getByRole('button', { name: /new flow/i })).toBeInTheDocument();
  });

  it('hides New Flow button when user lacks FLOW_EDIT', () => {
    setPermissions(['FLOW_READ']);
    renderPage();
    expect(screen.queryByRole('button', { name: /new flow/i })).not.toBeInTheDocument();
  });

  // ?new=1 param handling
  it('opens catalog and strips ?new=1 when user has FLOW_EDIT', async () => {
    render(
      <QueryClientProvider client={makeQC()}>
        <MemoryRouter initialEntries={['/flows?new=1']}>
          <FlowsListPage />
          <LocationProbe />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const heading = await screen.findByRole('heading', { name: /^templates$/i, level: 1 });
    expect(heading).toBeInTheDocument();
    // Mount effect strips the param so a refresh doesn't reopen the modal.
    expect(screen.getByTestId('location-search').textContent).not.toContain('new=1');
  });

  it('opens catalog when ?new=1 is added after mount (sidebar click while already on /flows)', async () => {
    function NewFlowTrigger() {
      const [, setSearchParams] = useSearchParams();
      return (
        <button type="button" onClick={() => setSearchParams({ new: '1' })}>
          add-new-param
        </button>
      );
    }

    render(
      <QueryClientProvider client={makeQC()}>
        <MemoryRouter initialEntries={['/flows']}>
          <FlowsListPage />
          <NewFlowTrigger />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    // Modal closed before the param is added.
    expect(
      screen.queryByRole('heading', { name: /^templates$/i, level: 1 }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /add-new-param/i }));

    const heading = await screen.findByRole('heading', {
      name: /^templates$/i,
      level: 1,
    });
    expect(heading).toBeInTheDocument();
  });

  it('does not open catalog when user lacks FLOW_EDIT', () => {
    setPermissions(['FLOW_READ']);
    render(
      <QueryClientProvider client={makeQC()}>
        <MemoryRouter initialEntries={['/flows?new=1']}>
          <FlowsListPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.queryByRole('heading', { name: /^templates$/i, level: 1 })).not.toBeInTheDocument();
  });

  // No active org (platform/super admin without impersonation) — orgId === ''.
  // Creating a flow needs an org, so the action must be blocked, not silently dead.
  describe('when there is no active organization', () => {
    beforeEach(() => {
      // FLOW_EDIT granted at the platform level (organizationId: null) so the
      // button still renders, but useActiveOrgId resolves to '' (no org membership).
      setPlatformOnlyPermissions(['FLOW_READ', 'FLOW_EDIT']);
    });

    it('disables the New Flow button and explains why', () => {
      renderPage();
      const btn = screen.getByRole('button', { name: /new flow/i });
      expect(btn).toBeDisabled();
      expect(screen.getByText(/select.*organization/i)).toBeInTheDocument();
    });

    it('does not open the catalog via ?new=1 when no org is active', () => {
      render(
        <QueryClientProvider client={makeQC()}>
          <MemoryRouter initialEntries={['/flows?new=1']}>
            <FlowsListPage />
          </MemoryRouter>
        </QueryClientProvider>,
      );
      expect(
        screen.queryByRole('heading', { name: /^templates$/i, level: 1 }),
      ).not.toBeInTheDocument();
    });

    it('does not open the catalog when the disabled New Flow button is clicked', () => {
      renderPage();
      fireEvent.click(screen.getByRole('button', { name: /new flow/i }));
      expect(
        screen.queryByRole('heading', { name: /^templates$/i, level: 1 }),
      ).not.toBeInTheDocument();
    });
  });

  // Drift rollup pill + driftOnly filter (Task 9). Rollup counts breaking +
  // updates flows ONLY — publish-pending is excluded from both the count and
  // the driftOnly filter (locked design decision).
  describe('drift rollup', () => {
    const fBreak = makeRow({ flowId: 'flow-break', name: 'Breaking Flow' });
    const fUpd = makeRow({ flowId: 'flow-upd', name: 'Updates Flow' });
    const fPub = makeRow({ flowId: 'flow-pub', name: 'Publish Pending Flow' });
    const fClean = makeRow({ flowId: 'flow-clean', name: 'Clean Flow' });

    beforeEach(() => {
      mockRows = [fBreak, fUpd, fPub, fClean];
      mockDriftMap = new Map<string, OrgFlowDriftSummaryRow>([
        [fBreak.flowId, { flowId: fBreak.flowId, draftCount: 0, publishedCount: 2, publishedBreaking: true }],
        [fUpd.flowId, { flowId: fUpd.flowId, draftCount: 1, publishedCount: 0, publishedBreaking: false }],
        [fPub.flowId, { flowId: fPub.flowId, draftCount: 0, publishedCount: 1, publishedBreaking: false }],
        // fClean intentionally absent from the map — no drift at all.
      ]);
    });

    it('rollup counts only breaking + updates flows and filters on click', async () => {
      renderPage();

      const rollup = await screen.findByTestId('drift-rollup');
      expect(rollup).toHaveTextContent('2'); // breaking + updates only
      expect(rollup).toHaveAttribute('aria-pressed', 'false');

      // Breaking row's chip surfaces the "Breaking" label.
      const breakRow = screen.getByTestId(`flow-row-${fBreak.flowId}`);
      expect(within(breakRow).getByTestId('drift-chip')).toHaveTextContent('Breaking');

      await userEvent.click(rollup);
      expect(rollup).toHaveAttribute('aria-pressed', 'true');
      // Only the two counted flows remain visible; publish-pending + clean are filtered out.
      expect(screen.getByTestId(`flow-row-${fBreak.flowId}`)).toBeInTheDocument();
      expect(screen.getByTestId(`flow-row-${fUpd.flowId}`)).toBeInTheDocument();
      expect(screen.queryByTestId(`flow-row-${fPub.flowId}`)).toBeNull();
      expect(screen.queryByTestId(`flow-row-${fClean.flowId}`)).toBeNull();

      // Clicking again un-toggles the filter — all four fixture rows return.
      await userEvent.click(rollup);
      expect(rollup).toHaveAttribute('aria-pressed', 'false');
      expect(screen.getByTestId(`flow-row-${fBreak.flowId}`)).toBeInTheDocument();
      expect(screen.getByTestId(`flow-row-${fUpd.flowId}`)).toBeInTheDocument();
      expect(screen.getByTestId(`flow-row-${fPub.flowId}`)).toBeInTheDocument();
      expect(screen.getByTestId(`flow-row-${fClean.flowId}`)).toBeInTheDocument();
    });
  });
});
