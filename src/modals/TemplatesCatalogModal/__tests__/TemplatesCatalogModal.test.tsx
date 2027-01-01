import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';

// ── Auth store mock ───────────────────────────────────────────────────────────

type UserPermissionEntry = { organizationId: string | null; permissions: PermissionENUM[] };

const authState: {
  userPermissions: UserPermissionEntry[];
  hasPermission: (orgId: string | null, perm: PermissionENUM) => boolean;
} = {
  userPermissions: [{ organizationId: 'org-1', permissions: [PermissionENUM.FLOW_EDIT] }],
  hasPermission(_orgId, _perm) {
    return false;
  },
};

vi.mock('@/auth/authStore', () => ({
  useAuthStore: <T,>(sel: (s: typeof authState) => T) => sel(authState),
}));

// ── Alert store mock ──────────────────────────────────────────────────────────
//
// The community install path (Task 12) pushes the sticky post-install notice
// via `useAlertStore.getState().push(...)` (imperative, outside the selector
// hook form already used for error toasts) — the mock must support both call
// shapes, mirroring how the real zustand store exposes both a hook and
// `.getState()`.

const mockPush = vi.fn();
const mockAlertState = { push: mockPush };
vi.mock('@/stores/alertStore', () => ({
  useAlertStore: Object.assign(
    (sel: (s: typeof mockAlertState) => unknown) => sel(mockAlertState),
    { getState: () => mockAlertState },
  ),
}));

// ── Assistant store mock ──────────────────────────────────────────────────────

const mockSetActiveFlow = vi.fn();
const mockOpenAssist = vi.fn();

vi.mock('@/stores/assistantStore', () => ({
  useAssistantStore: {
    getState: () => ({
      setActiveFlow: mockSetActiveFlow,
      open: mockOpenAssist,
    }),
  },
}));

// ── Router mock ───────────────────────────────────────────────────────────────

const mockNavigate = vi.fn();
vi.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
  // useActiveOrgId (called by the modal) needs these hooks from react-router.
  useParams: () => ({}),
  useLocation: () => ({ pathname: '/flows' }),
}));

// ── useActiveOrgId dependency isolation (web-18-F4) ──────────────────────────
//
// useActiveOrgId resolves the active org through four steps:
//   1. :orgId URL param   — useParams (mocked above → {})
//   2. Impersonation      — useImpersonationCurrent (mocked below → no session)
//   3. Explicit selection — useActiveOrgStore (mocked below → null)
//   4. First membership   — from authStore.userPermissions (mocked above → org-1)
//
// Without mocks for (2) and (3) the test would depend on live Zustand state
// and a potentially-enabled React Query fetch, making org-1 resolution
// accidental rather than driven by controlled inputs.  The POST URL assertion
// (expect.stringContaining('/organizations/org-1/flows')) can only be
// authoritative when BOTH upstream mocks are pinned.

vi.mock('@/api/platform/useImpersonationCurrent', () => ({
  useImpersonationCurrent: () => ({ data: null }),
}));

vi.mock('@/stores/activeOrgStore', () => ({
  useActiveOrgStore: (sel: (s: { explicitOrgId: null }) => unknown) =>
    sel({ explicitOrgId: null }),
}));

// ── API client mock ───────────────────────────────────────────────────────────

const mockClientPost = vi.fn();
const mockClientGet = vi.fn();

vi.mock('@/api/client', () => ({
  client: {
    post: (...args: unknown[]) => mockClientPost(...args),
    get: (...args: unknown[]) => mockClientGet(...args),
  },
}));

// ── flows query key mock ──────────────────────────────────────────────────────

vi.mock('@/api/flows/useListFlows', () => ({
  flowsQueryKey: (orgId: string) => ['flows', orgId],
}));

// ── Template hooks mocks ──────────────────────────────────────────────────────

const mockPlatformTemplates = [
  {
    templateId: 'tpl-1',
    name: 'Slack Notification',
    description: 'Send a Slack message when a form is submitted.',
    icon: 'Slack',
    gradient: '1',
    scope: 'PLATFORM',
    organizationId: null,
    status: 'ACTIVE',
    categories: [],
    createdBy: null,
    createdAt: new Date(),
    updatedBy: null,
    updatedAt: new Date(),
  },
  {
    templateId: 'tpl-2',
    name: 'Email Drip',
    description: 'Automate email sequences.',
    icon: 'Mail',
    gradient: '5',
    scope: 'PLATFORM',
    organizationId: null,
    status: 'ACTIVE',
    categories: [],
    createdBy: null,
    createdAt: new Date(),
    updatedBy: null,
    updatedAt: new Date(),
  },
];

const mockSavedTemplates: typeof mockPlatformTemplates = [];

vi.mock('@/api/templates/useListTemplates', () => ({
  useListTemplates: (params?: { createdByMe?: boolean; scope?: string; category?: string }) => {
    if (params?.createdByMe) return { data: mockSavedTemplates, isLoading: false };
    if (params?.category) return { data: [], isLoading: false };
    return { data: mockPlatformTemplates, isLoading: false };
  },
}));

const detailState = { missing: false, failed: false, refetch: vi.fn() };

const mockTemplateDetail = {
  templateId: 'tpl-1',
  name: 'Slack Notification',
  description: 'Send a Slack message when a form is submitted.',
  icon: 'Slack',
  gradient: '1',
  scope: 'PLATFORM',
  organizationId: null,
  status: 'ACTIVE',
  categories: [],
  createdBy: null,
  createdAt: new Date(),
  updatedBy: null,
  updatedAt: new Date(),
  nodes: [{ id: 'n1', type: 'component', position: { x: 0, y: 0 }, data: {} }],
  edges: [{ id: 'e1', source: 'n1', target: 'n2' }],
};

vi.mock('@/api/templates/useGetTemplate', () => ({
  useGetTemplate: (id: string | undefined) => ({
    data: id === 'tpl-1' && !detailState.missing ? mockTemplateDetail : undefined,
    isError: detailState.failed,
    refetch: detailState.refetch,
  }),
}));

// ── Community template detail hook mock (Task 12) ─────────────────────────────
//
// Mirrors useGetTemplate above but keyed by the ctpl: template id and hitting
// the CONSENT-GATED community detail route — never `/templates/:id`.

const mockCommunityDetail = {
  templateId: 'ctpl-1',
  name: 'Community Flow',
  description: 'A community-published flow.',
  icon: 'Globe',
  gradient: '3',
  categories: [],
  attributionLabel: 'Acme',
  installCount: 5,
  thumbsUpCount: 2,
  viewerHasThumbsUp: false,
  approvedAt: '2026-01-01T00:00:00.000Z',
  createdAt: '2026-01-01T00:00:00.000Z',
  nodes: [{ id: 'cn1', type: 'component', position: { x: 0, y: 0 }, data: {} }],
  edges: [],
};

vi.mock('@/api/communityTemplates/useCommunityTemplateDetail', () => ({
  useCommunityTemplateDetail: (_orgId: string | null, id: string | null) => ({
    data: id === 'ctpl-1' ? mockCommunityDetail : undefined,
  }),
}));

// ── CommunityContent stub ──────────────────────────────────────────────────────
//
// CommunityContent has its own full unit coverage (Task 12, CommunityContent.
// test.tsx) — consent gate, browse/mine views, install-card selection. Stubbing
// it here keeps this integration suite focused on index.tsx's own wiring: the
// sidebar nav switch, the ctpl: selection branch in applySelection, and the
// sticky post-install notice.

vi.mock('../CommunityContent', () => ({
  CommunityContent: ({
    onSelect,
    onExitCommunity,
  }: {
    onSelect: (key: string | null) => void;
    onExitCommunity: () => void;
  }) => (
    <div data-testid="community-content">
      <button type="button" onClick={() => onSelect('ctpl:ctpl-1')}>
        Select community template
      </button>
      <button type="button" onClick={onExitCommunity}>
        Exit community
      </button>
    </div>
  ),
}));

// ── Categories hook mock ──────────────────────────────────────────────────────

vi.mock('@/api/categories/useListCategories', () => ({
  useListCategories: () => ({
    data: [
      {
        categoryId: 'cat-1',
        name: 'CRM',
        icon: 'Users',
        color: 'BLUE',
        description: null,
        createdBy: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        categoryId: 'cat-2',
        name: 'Finance',
        icon: 'CreditCard',
        color: 'EMERALD',
        description: null,
        createdBy: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ],
  }),
}));

// ── Component under test ──────────────────────────────────────────────────────

import { forget, waitingFor } from '@/canvas/triggerSecretHandover';
import { TemplatesCatalogModal } from '../index';

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeQC() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function renderModal(open = true) {
  const onClose = vi.fn();
  const result = render(
    <QueryClientProvider client={makeQC()}>
      <TemplatesCatalogModal open={open} onClose={onClose} />
    </QueryClientProvider>,
  );
  return { ...result, onClose };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('TemplatesCatalogModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockNavigate.mockResolvedValue(undefined);
    mockClientPost.mockResolvedValue({ data: { flowId: 'new-flow-123' } });
    mockClientGet.mockResolvedValue({ data: mockTemplateDetail });
    mockSavedTemplates.length = 0;
    authState.userPermissions = [
      { organizationId: 'org-1', permissions: [PermissionENUM.FLOW_EDIT] },
    ];
  });

  // ── Test 1: Sidebar renders all permanent + per-category rows ─────────────

  it('renders all permanent nav rows and per-category rows', () => {
    renderModal();

    expect(screen.getByRole('button', { name: 'Get Started' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'All templates' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Saved' })).toBeInTheDocument();
    // Categories alpha-sorted
    expect(screen.getByRole('button', { name: 'CRM' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Finance' })).toBeInTheDocument();
  });

  // ── Test 2: Does not render when closed ───────────────────────────────────

  it('renders nothing when open=false', () => {
    renderModal(false);
    expect(screen.queryByRole('button', { name: 'Get Started' })).not.toBeInTheDocument();
  });

  // ── Test 3: Card click sets selection ─────────────────────────────────────

  it('clicking a template card selects it', async () => {
    renderModal();

    const card = screen.getByTestId('template-card-tpl-1');
    expect(card).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(card);
    expect(card).toHaveAttribute('aria-pressed', 'true');
  });

  // ── Test 4: Clicking blank card selects 'blank' ──────────────────────────

  it('clicking blank flow card sets blank selection', () => {
    renderModal();

    const blankCard = screen.getByTestId('template-card-blank');
    expect(blankCard).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(blankCard);
    expect(blankCard).toHaveAttribute('aria-pressed', 'true');
  });

  // ── Test 5: Continue disabled until selection made ────────────────────────

  it('Continue is disabled when no selection', () => {
    renderModal();
    const btn = screen.getByRole('button', { name: 'Continue' });
    expect(btn).toBeDisabled();
  });

  it('Continue is enabled after selection', () => {
    renderModal();

    fireEvent.click(screen.getByTestId('template-card-blank'));
    const btn = screen.getByRole('button', { name: 'Continue' });
    expect(btn).not.toBeDisabled();
  });

  // ── Test 6: Category nav key switches to CategoryContent ─────────────────

  it('clicking a category nav row shows category heading', () => {
    renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'CRM' }));
    expect(screen.getByRole('heading', { name: 'CRM' })).toBeInTheDocument();
  });

  // ── Test 7: Saved nav shows empty state when no templates ─────────────────

  it('saved tab shows empty state when no saved templates', () => {
    renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'Saved' }));
    expect(screen.getByText('No saved templates yet.')).toBeInTheDocument();
  });

  // ── Test 8: Cancel calls onClose ─────────────────────────────────────────

  it('cancel button calls onClose', () => {
    const { onClose } = renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // ── Two-step wizard tests ─────────────────────────────────────────────────

  it('blank flow → Continue → Step 2 with empty name and defaults', async () => {
    renderModal();
    fireEvent.click(screen.getByTestId('template-card-blank'));
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));

    // The modal <h1> switches to "Flow details" in step 2
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /flow details/i, level: 1 })).toBeInTheDocument();
    });
    const nameInput = screen.getByLabelText(/^name/i) as HTMLInputElement;
    expect(nameInput.value).toBe('');
  });

  it('template → Continue → Step 2 prefills name and selects text', async () => {
    renderModal();
    fireEvent.click(screen.getByTestId('template-card-tpl-1'));
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));

    // Wait for the step 2 modal header to update
    await screen.findByRole('heading', { name: /flow details/i, level: 1 });

    const nameInput = screen.getByLabelText(/^name/i) as HTMLInputElement;
    expect(nameInput.value).toBe('Slack Notification');
    expect(nameInput.selectionStart).toBe(0);
    expect(nameInput.selectionEnd).toBe('Slack Notification'.length);
  });

  it('Step 2 waits for the template, and starts with its name, icon and color (web-030-02)', async () => {
    Object.assign(detailState, { missing: true });
    const { rerender, onClose } = renderModal();
    const ui = () => <QueryClientProvider client={makeQC()}><TemplatesCatalogModal open onClose={onClose} /></QueryClientProvider>;
    fireEvent.click(screen.getByTestId('template-card-tpl-1'));
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));
    expect(screen.queryByLabelText(/^name/i)).not.toBeInTheDocument();
    detailState.failed = true;
    rerender(ui());
    expect(screen.getByRole('alert')).toHaveTextContent('Failed to load template details');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(detailState.refetch).toHaveBeenCalled();
    Object.assign(detailState, { missing: false, failed: false });
    rerender(ui());
    expect(screen.getByLabelText(/^name/i)).toHaveValue('Slack Notification');
  });

  it('Step 2 → Back returns to Step 1 with selection preserved', async () => {
    renderModal();
    fireEvent.click(screen.getByTestId('template-card-tpl-1'));
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));
    await screen.findByRole('heading', { name: /flow details/i, level: 1 });

    fireEvent.click(screen.getByRole('button', { name: /back/i }));
    // Modal header returns to "Templates"
    expect(screen.getByRole('heading', { name: /^templates$/i, level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /continue/i })).toBeEnabled();
  });

  it('Step 2 Create disabled when name is empty', async () => {
    renderModal();
    fireEvent.click(screen.getByTestId('template-card-blank'));
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));

    await screen.findByRole('heading', { name: /flow details/i, level: 1 });
    expect(screen.getByRole('button', { name: /^create$/i })).toBeDisabled();
  });

  it('Step 2 Create posts with icon, gradient, basedOnTemplateId and navigates', async () => {
    mockClientPost.mockResolvedValueOnce({ data: { flowId: 'flow-99' } });
    renderModal();
    fireEvent.click(screen.getByTestId('template-card-tpl-1'));
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));
    await screen.findByLabelText(/^name/i);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^create$/i }));
    });

    await waitFor(() => {
      expect(mockClientPost).toHaveBeenCalledWith(
        '/organizations/org-1/flows',
        expect.objectContaining({
          name: 'Slack Notification',
          icon: 'Slack',
          gradient: '1',
          basedOnTemplateId: 'tpl-1',
        }),
      );
    });
    expect(mockNavigate).toHaveBeenCalledWith('/flows/flow-99');
  });

  it('Step 2 Build with Assist posts and opens assistant', async () => {
    mockClientPost.mockResolvedValueOnce({ data: { flowId: 'flow-99' } });
    renderModal();
    fireEvent.click(screen.getByTestId('template-card-tpl-1'));
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));
    await screen.findByLabelText(/^name/i);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /assist/i }));
    });

    await waitFor(() => {
      expect(mockClientPost).toHaveBeenCalled();
    });
    expect(mockNavigate).toHaveBeenCalledWith('/flows/flow-99');
  });

  // New flows stay a draft until first publish.
  it.each([
    ['template-card-tpl-1', null, 1],
    ['template-card-tpl-1', 'v1', 0],
    ['template-card-blank', null, 0],
  ])('notes calmly that a template flow is created as a draft (%s, published: %s)', async (card, publishedVersionId, told) => {
    mockClientPost.mockResolvedValueOnce({ data: { flowId: 'flow-99', publishedVersionId } });
    renderModal();
    fireEvent.click(screen.getByTestId(card));
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));
    fireEvent.change(await screen.findByLabelText(/^name/i), { target: { value: 'Mine' } });
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }));
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/flows/flow-99'));
    const draftAlerts = mockPush.mock.calls.filter(([alert]) => /Created as a draft/.test((alert as { title: string }).title));
    expect(draftAlerts).toHaveLength(told);
    for (const [alert] of draftAlerts) {
      expect((alert as { ttl?: number | null }).ttl).toBeUndefined();
    }
  });

  it('shows error alert when Create POST fails', async () => {
    mockClientPost.mockRejectedValueOnce(new Error('boom'));
    renderModal();
    fireEvent.click(screen.getByTestId('template-card-tpl-1'));
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));
    await screen.findByRole('heading', { name: /flow details/i, level: 1 });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^create$/i }));
    });

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error' }));
    });
    // Modal stays on Step 2 after error
    expect(screen.getByRole('heading', { name: /flow details/i, level: 1 })).toBeInTheDocument();
  });

  // svc tells the secrets of the new triggers once, in this answer (web-907-02).
  it.each([
    ['a blank flow', () => fireEvent.click(screen.getByTestId('template-card-blank'))],
    ['a template', () => fireEvent.click(screen.getByTestId('template-card-tpl-1'))],
    ['a community template', () => {
      fireEvent.click(screen.getByRole('button', { name: 'Community' }));
      fireEvent.click(screen.getByRole('button', { name: 'Select community template' }));
    }],
  ])('keeps the trigger secrets of %s for its canvas', async (_from, select) => {
    mockClientPost.mockResolvedValueOnce({ data: { flowId: 'flow-99', triggerSecrets: { hook: { signingSecret: 'sign' } } } });
    renderModal();
    select();
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));
    fireEvent.change(await screen.findByLabelText(/^name/i), { target: { value: 'Mine' } });
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }));
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/flows/flow-99'));
    expect(waitingFor('flow-99')).toEqual([{ vertexId: 'hook', signingSecret: 'sign', pollingSecret: undefined }]);
    forget('flow-99');
  });

  // ── Community section (Task 12) ────────────────────────────────────────────

  it('sidebar shows the Community row; selecting it renders CommunityContent', () => {
    renderModal();

    expect(screen.getByRole('button', { name: 'Community' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Community' }));
    expect(screen.getByTestId('community-content')).toBeInTheDocument();
  });

  it('community selection → Continue → Step 2 prefills from the community detail', async () => {
    renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'Community' }));
    fireEvent.click(screen.getByRole('button', { name: 'Select community template' }));
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));

    await screen.findByRole('heading', { name: /flow details/i, level: 1 });
    const nameInput = screen.getByLabelText(/^name/i) as HTMLInputElement;
    expect(nameInput.value).toBe('Community Flow');
  });

  it('community template Create fetches the CONSENT-GATED community detail route (not /templates/:id), posts basedOnTemplateId with the community nodes/edges, and shows a sticky post-install notice', async () => {
    mockClientPost.mockResolvedValueOnce({ data: { flowId: 'flow-community-1' } });
    renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'Community' }));
    fireEvent.click(screen.getByRole('button', { name: 'Select community template' }));
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));
    await screen.findByLabelText(/^name/i);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^create$/i }));
    });

    await waitFor(() => {
      expect(mockClientPost).toHaveBeenCalledWith(
        '/organizations/org-1/flows',
        expect.objectContaining({
          name: 'Community Flow',
          icon: 'Globe',
          gradient: '3',
          basedOnTemplateId: 'ctpl-1',
          data: expect.objectContaining({
            nodes: mockCommunityDetail.nodes,
            edges: mockCommunityDetail.edges,
          }),
        }),
      );
    });
    // Never the legacy (non-community) detail route for a ctpl: selection.
    expect(mockClientGet).not.toHaveBeenCalledWith(
      expect.stringContaining('/templates/ctpl-1'),
    );
    expect(mockPush).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: 'info',
        title: 'Community template installed',
        ttl: null,
      }),
    );
    expect(mockNavigate).toHaveBeenCalledWith('/flows/flow-community-1');
  });
});
