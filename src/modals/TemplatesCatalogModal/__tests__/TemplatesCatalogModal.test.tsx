import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';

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

const mockPush = vi.fn();
vi.mock('@/stores/alertStore', () => ({
  useAlertStore: (sel: (s: { push: typeof mockPush }) => unknown) => sel({ push: mockPush }),
}));

// ── Router mock ───────────────────────────────────────────────────────────────

const mockNavigate = vi.fn();
vi.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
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
    archivedAt: null,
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
    archivedAt: null,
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

const mockTemplateDetail = {
  templateId: 'tpl-1',
  name: 'Slack Notification',
  description: 'Send a Slack message when a form is submitted.',
  icon: 'Slack',
  gradient: '1',
  scope: 'PLATFORM',
  organizationId: null,
  archivedAt: null,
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
    data: id === 'tpl-1' ? mockTemplateDetail : undefined,
  }),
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

  // ── Test 5: Start building disabled until selection made ─────────────────

  it('Start building is disabled when no selection', () => {
    renderModal();
    const btn = screen.getByRole('button', { name: 'Start building' });
    expect(btn).toBeDisabled();
  });

  it('Start building is enabled after selection', () => {
    renderModal();

    fireEvent.click(screen.getByTestId('template-card-blank'));
    const btn = screen.getByRole('button', { name: 'Start building' });
    expect(btn).not.toBeDisabled();
  });

  // ── Test 6: Blank flow path calls create with empty data + null templateId

  it('blank selection posts correct payload', async () => {
    renderModal();

    fireEvent.click(screen.getByTestId('template-card-blank'));

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Start building' }));
    });

    await waitFor(() => {
      expect(mockClientPost).toHaveBeenCalledTimes(1);
    });

    const [url, body] = mockClientPost.mock.calls[0] as [string, Record<string, unknown>];
    expect(url).toBe('/organizations/org-1/flows');
    expect(body.basedOnTemplateId).toBeNull();
    expect((body.data as { nodes: unknown[] }).nodes).toEqual([]);
    expect((body.data as { edges: unknown[] }).edges).toEqual([]);
    expect(mockNavigate).toHaveBeenCalledWith('/flows/new-flow-123');
  });

  // ── Test 7: Template path calls create with nodes + edges + templateId ────

  it('template selection posts correct payload with nodes, edges, basedOnTemplateId', async () => {
    renderModal();

    fireEvent.click(screen.getByTestId('template-card-tpl-1'));

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Start building' }));
    });

    await waitFor(() => {
      expect(mockClientPost).toHaveBeenCalledTimes(1);
    });

    const [url, body] = mockClientPost.mock.calls[0] as [string, Record<string, unknown>];
    expect(url).toBe('/organizations/org-1/flows');
    expect(body.basedOnTemplateId).toBe('tpl-1');
    expect(body.name).toBe('Slack Notification (copy)');
    const data = body.data as { nodes: unknown[]; edges: unknown[] };
    expect(data.nodes).toEqual(mockTemplateDetail.nodes);
    expect(data.edges).toEqual(mockTemplateDetail.edges);
    expect(mockNavigate).toHaveBeenCalledWith('/flows/new-flow-123');
  });

  // ── Test 8: Category nav key switches to CategoryContent ─────────────────

  it('clicking a category nav row shows category heading', () => {
    renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'CRM' }));
    expect(screen.getByRole('heading', { name: 'CRM' })).toBeInTheDocument();
  });

  // ── Test 9: Saved nav shows empty state when no templates ─────────────────

  it('saved tab shows empty state when no saved templates', () => {
    renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'Saved' }));
    expect(screen.getByText('No saved templates yet.')).toBeInTheDocument();
  });

  // ── Test 10: Cancel calls onClose ────────────────────────────────────────

  it('cancel button calls onClose', () => {
    const { onClose } = renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
