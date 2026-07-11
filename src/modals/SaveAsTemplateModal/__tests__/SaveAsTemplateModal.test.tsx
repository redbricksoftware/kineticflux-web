import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PermissionENUM, TemplateScopeENUM } from '@kineticflux/shared-dto/enums/index';
import type { PendingConsentNoticeDTO } from '@kineticflux/shared-dto/consent/consentNotice.dto';

// ── Shared auth state ──────────────────────────────────────────────────────

type UserPermissionEntry = { organizationId: string | null; permissions: PermissionENUM[] };

const authState: {
  userPermissions: UserPermissionEntry[];
  hasPermission: (orgId: string | null, perm: PermissionENUM) => boolean;
} = {
  userPermissions: [],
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
}));

// ── Alert store ─────────────────────────────────────────────────────────────

const mockPush = vi.fn();
vi.mock('@/stores/alertStore', () => ({
  useAlertStore: (sel: (s: { push: typeof mockPush }) => unknown) =>
    sel({ push: mockPush }),
}));

// ── API hooks ────────────────────────────────────────────────────────────────

const mockCreateMutate = vi.fn();
const mockUpdateMutate = vi.fn();

vi.mock('@/api/templates/useCreateTemplate', () => ({
  useCreateTemplate: () => ({
    mutateAsync: mockCreateMutate,
    isPending: false,
  }),
}));

vi.mock('@/api/templates/useUpdateTemplate', () => ({
  useUpdateTemplate: () => ({
    mutateAsync: mockUpdateMutate,
    isPending: false,
  }),
}));

const mockTemplatesList: { templateId: string; name: string; description: string | null; updatedAt: Date; lockVersion: number }[] = [];

vi.mock('@/api/templates/useListTemplates', () => ({
  useListTemplates: () => ({
    data: mockTemplatesList,
  }),
}));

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

// ── Consent gate (per CommunityContent.test.tsx's established style: mock
// useConsentGate directly — its own re-prompt/sentinel logic is unit-tested in
// src/hooks/useConsentGate.test.ts and must NOT be reimplemented here. Render
// the REAL ConsentModal so the Cancel/Acknowledge wiring is exercised; only
// its network dependency (useAcknowledgeConsent) is mocked. ─────────────────

const mockGate = vi.fn();
vi.mock('@/hooks/useConsentGate', () => ({
  useConsentGate: () => mockGate(),
}));

const mockAckMutate = vi.fn();
vi.mock('@/api/consent/useAcknowledgeConsent', () => ({
  useAcknowledgeConsent: () => ({
    mutate: (vars: { noticeId: string; noticeVersion: number }, opts?: { onSuccess?: () => void }) => {
      mockAckMutate(vars);
      opts?.onSuccess?.();
    },
    isPending: false,
  }),
}));

function unblockedGate(overrides: Partial<ReturnType<typeof mockGate>> = {}) {
  return {
    loading: false,
    blocked: false,
    notice: null,
    orgId: 'org-1',
    markAcknowledged: vi.fn(),
    ...overrides,
  };
}

function makeConsentNotice(overrides: Partial<PendingConsentNoticeDTO> = {}): PendingConsentNoticeDTO {
  return {
    noticeId: 'n1',
    key: 'community-templates-disclaimer',
    title: 'Community Templates',
    body: 'Please read this before browsing.',
    version: 1,
    gateType: 'FEATURE',
    featureKey: 'COMMUNITY_TEMPLATES',
    minAckRole: null,
    ackMode: 'PER_USER',
    frequency: 'ONCE',
    canSign: true,
    satisfied: false,
    ...overrides,
  } as unknown as PendingConsentNoticeDTO;
}

// ── Task-11 community API hooks ─────────────────────────────────────────────

const mockPublishCommunityMutate = vi.fn();
vi.mock('@/api/communityTemplates/usePublishCommunityTemplate', () => ({
  usePublishCommunityTemplate: () => ({
    mutateAsync: mockPublishCommunityMutate,
    isPending: false,
  }),
}));

const mockPublishUpdateMutate = vi.fn();
vi.mock('@/api/communityTemplates/useCommunityTemplateActions', () => ({
  usePublishCommunityTemplateUpdate: () => ({
    mutateAsync: mockPublishUpdateMutate,
    isPending: false,
  }),
}));

const mockMyCommunityTemplates: { templateId: string; name: string }[] = [];
vi.mock('@/api/communityTemplates/useMyCommunityTemplates', () => ({
  useMyCommunityTemplates: () => ({
    data: mockMyCommunityTemplates,
    isPending: false,
    isError: false,
  }),
}));

// ── Component under test ──────────────────────────────────────────────────────

import { SaveAsTemplateForm } from '../index';

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeQC() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function renderModal(
  props: {
    permissions?: UserPermissionEntry[];
    onCancel?: () => void;
    onSaved?: () => void;
    flow?: Parameters<typeof SaveAsTemplateForm>[0]['flow'];
  } = {},
) {
  const {
    permissions = [
      { organizationId: 'org-1', permissions: [PermissionENUM.TEMPLATE_CREATE_ORG] },
    ],
    onCancel = vi.fn(),
    onSaved = vi.fn(),
    flow = {
      flowId: 'flow-1',
      organizationId: 'org-1',
      description: 'A test flow',
      data: { nodes: [], edges: [] },
    },
  } = props;

  authState.userPermissions = permissions;

  return render(
    <QueryClientProvider client={makeQC()}>
      <SaveAsTemplateForm flow={flow} onCancel={onCancel} onSaved={onSaved} />
    </QueryClientProvider>,
  );
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('SaveAsTemplateModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCreateMutate.mockResolvedValue({ templateId: 't1', name: 'My Template' });
    mockUpdateMutate.mockResolvedValue({ templateId: 't1', name: 'My Template' });
    mockTemplatesList.length = 0;
    mockGate.mockReturnValue(unblockedGate());
    mockPublishCommunityMutate.mockResolvedValue({ templateId: 'ct-1', name: 'My Template' });
    mockPublishUpdateMutate.mockResolvedValue({ templateId: 'ct-1', name: 'My Template' });
    mockMyCommunityTemplates.length = 0;
  });

  // ── Test 1: Renders all form sections ──────────────────────────────────────

  it('renders all form sections', () => {
    renderModal();

    expect(screen.getByLabelText('Name *')).toBeInTheDocument();
    expect(screen.getByLabelText('Description')).toBeInTheDocument();
    // Categories
    expect(screen.getByRole('group', { name: 'Categories' })).toBeInTheDocument();
    expect(screen.getByText('CRM')).toBeInTheDocument();
    expect(screen.getByText('Finance')).toBeInTheDocument();
    // Icon picker button
    expect(screen.getByRole('button', { name: /change icon/i })).toBeInTheDocument();
    // Gradient picker
    expect(screen.getByRole('group', { name: /gradient picker/i })).toBeInTheDocument();
    // Footer buttons
    expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /save.*template/i })).toBeInTheDocument();
  });

  // ── Test 2: Save button disabled when name is empty ────────────────────────

  it('disables Save button when name is empty', () => {
    renderModal();
    const saveBtn = screen.getByRole('button', { name: /save.*template/i });
    expect(saveBtn).toBeDisabled();
  });

  it('enables Save button when name is entered', async () => {
    renderModal();
    const nameInput = screen.getByLabelText('Name *');
    fireEvent.change(nameInput, { target: { value: 'My Template' } });
    const saveBtn = screen.getByRole('button', { name: /save.*template/i });
    expect(saveBtn).not.toBeDisabled();
  });

  // ── Test 3: Save button disabled when user has no eligible scope ───────────

  it('disables Save button and shows warning when user has no eligible scope', () => {
    renderModal({ permissions: [] });
    expect(
      screen.getByText(/You do not have permission to create templates/),
    ).toBeInTheDocument();

    const nameInput = screen.getByLabelText('Name *');
    fireEvent.change(nameInput, { target: { value: 'My Template' } });
    const saveBtn = screen.getByRole('button', { name: /save.*template/i });
    expect(saveBtn).toBeDisabled();
  });

  // ── Test 4: Submit posts correct payload ───────────────────────────────────

  it('submits with correct scope, blankedFields, and categoryIds', async () => {
    const flow = {
      flowId: 'flow-abc',
      organizationId: 'org-1',
      description: null,
      data: {
        nodes: [
          {
            id: 'n1',
            data: {
              node: {
                display_name: 'SlackNode',
                template: {
                  // Non-empty value so scanFields picks it up as SECRET_LOCKED
                  api_key: { _input_type: 'SecretStrInput', display_name: 'API Key', value: 'sk-real' },
                },
              },
            },
          },
        ],
        edges: [],
      },
    };

    renderModal({
      flow,
      permissions: [
        { organizationId: 'org-1', permissions: [PermissionENUM.TEMPLATE_CREATE_ORG] },
      ],
    });

    // Enter name
    fireEvent.change(screen.getByLabelText('Name *'), { target: { value: 'Slack Flow' } });

    // Select a category
    fireEvent.click(screen.getByRole('button', { name: 'CRM' }));

    // The expanded strip panel should be rendered (ExpandedStripPanel summary text)
    expect(screen.getByText(/What gets stored in this template/)).toBeInTheDocument();

    // Submit
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /save.*template/i }));
    });

    expect(mockCreateMutate).toHaveBeenCalledTimes(1);
    const callArg = mockCreateMutate.mock.calls[0]![0] as {
      orgId: string | undefined;
      body: { name: string; scope: string; categoryIds: string[]; blankedFields: { nodeId: string; fieldName: string }[] };
    };
    expect(callArg.body.name).toBe('Slack Flow');
    expect(callArg.body.scope).toBe(TemplateScopeENUM.ORG);
    expect(callArg.body.categoryIds).toContain('cat-1');
    // api_key is a SECRET_LOCKED field — always included in blankedFields
    expect(callArg.body.blankedFields).toContainEqual({ nodeId: 'n1', fieldName: 'api_key' });
    expect(callArg.orgId).toBe('org-1');
  });

  it('blanks a secret-shaped value in a plain-text field by default, keeps ordinary values (WEB-SEC-005)', async () => {
    const flow = {
      flowId: 'flow-abc',
      organizationId: 'org-1',
      description: null,
      data: {
        nodes: [
          {
            id: 'n1',
            data: {
              node: {
                display_name: 'HTTP',
                template: {
                  // NOT secret-typed, but the value is a Slack token → suspected
                  authHeader: { display_name: 'Auth Header', value: 'xoxb-1234567890abcdefghij' },
                  // ordinary value → must NOT be blanked by default
                  path: { display_name: 'Path', value: '/webhooks/incoming' },
                },
              },
            },
          },
        ],
        edges: [],
      },
    };

    renderModal({
      flow,
      permissions: [{ organizationId: 'org-1', permissions: [PermissionENUM.TEMPLATE_CREATE_ORG] }],
    });

    fireEvent.change(screen.getByLabelText('Name *'), { target: { value: 'HTTP Flow' } });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /save.*template/i }));
    });

    expect(mockCreateMutate).toHaveBeenCalledTimes(1);
    const callArg = mockCreateMutate.mock.calls[0]![0] as {
      body: { blankedFields: { nodeId: string; fieldName: string }[] };
    };
    // suspected-secret plaintext value → blanked by default
    expect(callArg.body.blankedFields).toContainEqual({ nodeId: 'n1', fieldName: 'authHeader' });
    // ordinary value → kept (not blanked) by default
    expect(callArg.body.blankedFields).not.toContainEqual({ nodeId: 'n1', fieldName: 'path' });
  });

  // ── Test 5: 409 → ConfirmOverwriteDialog appears ──────────────────────────

  it('shows ConfirmOverwriteDialog when 409 conflict is returned', async () => {
    const conflict = {
      templateId: 't-conflict',
      name: 'Existing Template',
      description: 'Conflict description',
      updatedAt: new Date('2026-01-01T00:00:00Z'),
      lockVersion: 5,
    };
    mockTemplatesList.push(conflict);

    const err = Object.assign(new Error('Conflict'), {
      response: { status: 409 },
    });
    mockCreateMutate.mockRejectedValueOnce(err);

    renderModal();

    fireEvent.change(screen.getByLabelText('Name *'), {
      target: { value: 'Existing Template' },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /save.*template/i }));
    });

    // The dialog title
    await waitFor(() => {
      expect(screen.getByText(/overwrite.*template/i)).toBeInTheDocument();
    });
    expect(screen.getByText('Existing Template')).toBeInTheDocument();
    expect(screen.getByText('Conflict description')).toBeInTheDocument();
  });

  // ── Test 6: Confirm in dialog → calls update mutation ─────────────────────

  it('calls updateTemplate when Overwrite is confirmed', async () => {
    const conflict = {
      templateId: 't-conflict',
      name: 'Existing Template',
      description: null,
      updatedAt: new Date('2026-01-01T00:00:00Z'),
      lockVersion: 7,
    };
    mockTemplatesList.push(conflict);

    const err = Object.assign(new Error('Conflict'), {
      response: { status: 409 },
    });
    mockCreateMutate.mockRejectedValueOnce(err);

    renderModal();

    fireEvent.change(screen.getByLabelText('Name *'), {
      target: { value: 'Existing Template' },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /save.*template/i }));
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Overwrite' })).toBeInTheDocument();
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Overwrite' }));
    });

    expect(mockUpdateMutate).toHaveBeenCalledTimes(1);
    const updateArg = mockUpdateMutate.mock.calls[0]![0] as {
      templateId: string;
      body: { lockVersion: number };
    };
    expect(updateArg.templateId).toBe('t-conflict');
    // Must forward the REAL optimistic-lock version from the conflicting row,
    // not the hardcoded 0 that never matches TypeORM's @VersionColumn (>=1) and
    // always produced a 409 TEMPLATE_STALE.
    expect(updateArg.body.lockVersion).toBe(7);
  });

  // ── Test 7: Scope radio only when eligible for BOTH ───────────────────────

  it('does NOT render scope radio when user only has ORG eligibility', () => {
    renderModal({
      permissions: [
        { organizationId: 'org-1', permissions: [PermissionENUM.TEMPLATE_CREATE_ORG] },
      ],
    });
    expect(screen.queryByRole('radio', { name: /Platform/ })).not.toBeInTheDocument();
  });

  it('does NOT render scope radio when user only has PLATFORM eligibility', () => {
    renderModal({
      permissions: [
        { organizationId: null, permissions: [PermissionENUM.TEMPLATE_CREATE_PLATFORM] },
      ],
    });
    expect(screen.queryByRole('radio', { name: /Platform/ })).not.toBeInTheDocument();
  });

  it('renders scope radio when user has BOTH PLATFORM and ORG eligibility', () => {
    renderModal({
      permissions: [
        { organizationId: null, permissions: [PermissionENUM.TEMPLATE_CREATE_PLATFORM] },
        { organizationId: 'org-1', permissions: [PermissionENUM.TEMPLATE_CREATE_ORG] },
      ],
    });
    expect(screen.getByRole('radio', { name: /Platform/ })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Organization/ })).toBeInTheDocument();
  });

  // ── Test 8: ExpandedStripPanel with correct fields ───────────────────────

  it('renders ExpandedStripPanel with fields from scanFields', () => {
    const flow = {
      flowId: 'flow-abc',
      organizationId: 'org-1',
      description: null,
      data: {
        nodes: [
          {
            id: 'n1',
            data: {
              node: {
                display_name: 'SlackNode',
                template: {
                  // Non-empty value so scanFields picks it up
                  api_key: { _input_type: 'SecretStrInput', display_name: 'API Key', value: 'sk-real' },
                },
              },
            },
          },
        ],
        edges: [],
      },
    };

    renderModal({ flow });

    // ExpandedStripPanel summary is rendered
    expect(screen.getByText(/What gets stored in this template/)).toBeInTheDocument();
  });

  it('marks password=true fields as locked in the ExpandedStripPanel', async () => {
    const flow = {
      flowId: 'flow-abc',
      organizationId: 'org-1',
      description: null,
      data: {
        nodes: [
          {
            id: 'n1',
            data: {
              node: {
                display_name: 'DBNode',
                template: {
                  db_password: {
                    password: true,
                    display_name: 'DB Password',
                    value: 'secret',
                    _input_type: 'SecretStrInput',
                  },
                },
              },
            },
          },
        ],
        edges: [],
      },
    };

    renderModal({ flow });

    // ExpandedStripPanel renders open by default — "Always blanked" is immediately visible
    await waitFor(() => {
      expect(screen.getByText('Always blanked')).toBeInTheDocument();
    });

    // Locked field label is visible
    expect(screen.getByText('DB Password')).toBeInTheDocument();
  });

  // ── Task 13: "Publish to community" destination ───────────────────────────

  describe('community publish destination', () => {
    it('shows a "Publish to community" destination radio for a user with TEMPLATE_CREATE_ORG', () => {
      renderModal();
      expect(screen.getByRole('radio', { name: /Publish to community/i })).toBeInTheDocument();
    });

    it('selecting community with a blocked consent gate renders ConsentModal; Cancel reverts to the previous scope', () => {
      const notice = makeConsentNotice();
      mockGate.mockReturnValue({
        loading: false,
        blocked: true,
        notice,
        orgId: 'org-1',
        markAcknowledged: vi.fn(),
      });

      renderModal();

      // Default scope for an ORG-only-eligible user is Organization.
      const orgRadio = screen.getByRole('radio', { name: /Organization/i });
      expect(orgRadio).toBeChecked();

      fireEvent.click(screen.getByRole('radio', { name: /Publish to community/i }));

      // ConsentModal renders with the blocked notice.
      expect(screen.getByText(notice.title)).toBeInTheDocument();
      // Scope has NOT actually flipped yet — held in pendingScope.
      expect(orgRadio).toBeChecked();
      expect(screen.getByRole('radio', { name: /Publish to community/i })).not.toBeChecked();

      // Cancel ("Go back") reverts — modal closes, scope stays Organization,
      // attribution fieldset never appears.
      fireEvent.click(screen.getByRole('button', { name: /go back/i }));

      expect(screen.queryByText(notice.title)).not.toBeInTheDocument();
      expect(screen.getByRole('radio', { name: /Organization/i })).toBeChecked();
      expect(screen.queryByRole('radio', { name: /Publish to community/i })).not.toBeChecked();
      expect(screen.queryByText('Attribution')).not.toBeInTheDocument();
    });

    it('selecting community with an unblocked gate reveals the attribution fieldset (org name default)', () => {
      renderModal();

      fireEvent.click(screen.getByRole('radio', { name: /Publish to community/i }));

      expect(screen.getByRole('radio', { name: /Publish to community/i })).toBeChecked();
      expect(screen.getByText('Attribution')).toBeInTheDocument();
      const orgNameRadio = screen.getByRole('radio', { name: /Show my organization's name/i });
      const anonymousRadio = screen.getByRole('radio', { name: /Publish anonymously/i });
      expect(orgNameRadio).toBeChecked();
      expect(anonymousRadio).not.toBeChecked();
    });

    it('submits with community scope calling usePublishCommunityTemplate with sourceFlowId + attribution, no scope/organizationId in body', async () => {
      const flow = {
        flowId: 'flow-abc',
        organizationId: 'org-1',
        description: null,
        data: {
          nodes: [
            {
              id: 'n1',
              data: {
                node: {
                  display_name: 'SlackNode',
                  template: {
                    api_key: { _input_type: 'SecretStrInput', display_name: 'API Key', value: 'sk-real' },
                  },
                },
              },
            },
          ],
          edges: [],
        },
      };

      renderModal({ flow });

      fireEvent.change(screen.getByLabelText('Name *'), { target: { value: 'Community Flow' } });
      fireEvent.click(screen.getByRole('radio', { name: /Publish to community/i }));
      fireEvent.click(screen.getByRole('radio', { name: /Publish anonymously/i }));

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /save.*template/i }));
      });

      expect(mockPublishCommunityMutate).toHaveBeenCalledTimes(1);
      const callArg = mockPublishCommunityMutate.mock.calls[0]![0] as {
        orgId: string;
        body: Record<string, unknown>;
      };
      expect(callArg.orgId).toBe('org-1');
      expect(callArg.body).toMatchObject({
        sourceFlowId: 'flow-abc',
        name: 'Community Flow',
        attribution: 'ANONYMOUS',
      });
      expect(callArg.body.blankedFields).toContainEqual({ nodeId: 'n1', fieldName: 'api_key' });
      expect(callArg.body).not.toHaveProperty('scope');
      expect(callArg.body).not.toHaveProperty('organizationId');
    });

    it('409 on community publish opens a confirm-update dialog; confirming calls publishUpdate with the same body against the conflicting templateId', async () => {
      mockMyCommunityTemplates.push({ templateId: 'ct-conflict', name: 'Community Flow' });
      const err = Object.assign(new Error('Conflict'), { response: { status: 409 } });
      mockPublishCommunityMutate.mockRejectedValueOnce(err);

      renderModal();

      fireEvent.change(screen.getByLabelText('Name *'), { target: { value: 'Community Flow' } });
      fireEvent.click(screen.getByRole('radio', { name: /Publish to community/i }));

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /save.*template/i }));
      });

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /publish update/i })).toBeInTheDocument();
      });

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /publish update/i }));
      });

      expect(mockPublishUpdateMutate).toHaveBeenCalledTimes(1);
      const updateArg = mockPublishUpdateMutate.mock.calls[0]![0] as {
        orgId: string;
        templateId: string;
        body: Record<string, unknown>;
      };
      expect(updateArg.orgId).toBe('org-1');
      expect(updateArg.templateId).toBe('ct-conflict');
      expect(updateArg.body).toMatchObject({
        sourceFlowId: 'flow-1',
        name: 'Community Flow',
        attribution: 'ORG_NAME',
      });
    });

    it('success closes the modal and shows the scanning-info toast', async () => {
      const onSaved = vi.fn();
      renderModal({ onSaved });

      fireEvent.change(screen.getByLabelText('Name *'), { target: { value: 'Community Flow' } });
      fireEvent.click(screen.getByRole('radio', { name: /Publish to community/i }));

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /save.*template/i }));
      });

      expect(onSaved).toHaveBeenCalledTimes(1);
      expect(mockPush).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: 'info',
          title: expect.stringMatching(/submitted/i),
        }),
      );
      // Regular TTL (not sticky) — the alert call must not force ttl: null.
      const alertArg = mockPush.mock.calls[mockPush.mock.calls.length - 1]![0] as { ttl?: number | null };
      expect(alertArg.ttl).not.toBeNull();
    });
  });
});
