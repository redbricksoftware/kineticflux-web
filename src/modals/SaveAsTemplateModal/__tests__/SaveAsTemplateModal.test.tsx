import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { PermissionENUM, TemplateScopeENUM } from '@kineticflux/shared-dto/enums/index';
import type { PendingConsentNoticeDTO } from '@kineticflux/shared-dto/consent/consentNotice.dto';

// ── Shared auth state ──────────────────────────────────────────────────────

type UserPermissionEntry = { organizationId: string | null; permissions: PermissionENUM[] };

// `user` is REAL here on purpose: the modal's overwrite path gates on
// `existing.createdBy === currentUserId`, and a mock without a user makes that
// `undefined === undefined` — every ownership assertion would pass even with
// the gate deleted or inverted. Fixtures below always set createdBy explicitly.
const CURRENT_USER_ID = 'user-me';
const TEAMMATE_USER_ID = 'user-teammate';

const authState: {
  userPermissions: UserPermissionEntry[];
  user: { userId: string } | null;
  hasPermission: (orgId: string | null, perm: PermissionENUM) => boolean;
} = {
  userPermissions: [],
  user: { userId: CURRENT_USER_ID },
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
  useAlertStore: Object.assign((sel: (s: { push: typeof mockPush }) => unknown) => sel({ push: mockPush }), { getState: () => ({ push: mockPush }) }),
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

// `organizationId` and `createdBy` are REQUIRED on this fixture, not optional:
// the conflict lookup keys on the row's bucket (uq_template_name_per_scope) and
// the overwrite offer gates on authorship. Leaving either off is what made the
// ownership assertions vacuous.
type TemplateListFixture = {
  templateId: string;
  name: string;
  description: string | null;
  updatedAt: Date;
  lockVersion: number;
  organizationId: string | null;
  createdBy: string | null;
  aiSummary?: string | null;
  aiUsageNotes?: string | null;
};
const mockTemplatesList: TemplateListFixture[] = [];

const mockGetTemplate = vi.fn();
vi.mock('@/api/templates/useGetTemplate', () => ({ getTemplate: (id: string) => mockGetTemplate(id) }));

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

// ── Component manifests (drive scanFields' secret classification) ────────────
// InputTypeENUM is a string enum ('SECRET'/'STRING'), so raw string types work
// in this hoisted fixture. All flat fixtures below use componentId 'test.node'.
const { testManifests } = vi.hoisted(() => ({
  testManifests: new Map([
    [
      'test.node',
      {
        componentId: 'test.node',
        displayName: 'Test Node',
        inputs: [
          { type: 'SECRET', name: 'api_key', displayName: 'API Key' },
          { type: 'SECRET', name: 'db_password', displayName: 'DB Password' },
          { type: 'STRING', name: 'authHeader', displayName: 'Auth Header' },
          { type: 'STRING', name: 'verifyToken', displayName: 'Verify Token' },
          { type: 'STRING', name: 'path', displayName: 'Path' },
          { type: 'STRING', name: 'channel', displayName: 'Channel' },
        ],
      },
    ],
  ]),
}));
const loaded = vi.hoisted(() => ({ value: true }));
vi.mock('@/hooks/useComponentManifests', () => ({
  useManifests: () => (loaded.value ? testManifests : new Map()),
  useComponentManifests: () => ({ data: loaded.value ? [...testManifests.values()] : undefined, isError: false }),
}));

// ── Component under test ──────────────────────────────────────────────────────

import { SaveAsTemplateForm, SaveAsTemplateModal } from '../index';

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
  it.each([true, false])('says whether the draft has changes that are not stored: %s (web-029-01)', (hasUnpublishedChanges) => {
    renderModal({ flow: { flowId: 'flow-1', organizationId: 'org-1', data: { nodes: [], edges: [] }, hasUnpublishedChanges } });
    expect(screen.queryAllByText(/made from the published version/)).toHaveLength(hasUnpublishedChanges ? 1 : 0);
  });

  beforeEach(() => {
    vi.clearAllMocks();
    authState.user = { userId: CURRENT_USER_ID };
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

  it("prefills Description from the source flow's description", () => {
    renderModal({
      flow: {
        flowId: 'flow-1',
        organizationId: 'org-1',
        description: 'Nightly Stripe reconciliation',
        data: { nodes: [], edges: [] },
      },
    });
    expect(screen.getByLabelText('Description')).toHaveValue('Nightly Stripe reconciliation');
  });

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

  it('names the fields that svc left out besides those asked for (svc-948-01)', async () => {
    mockCreateMutate.mockResolvedValueOnce({ templateId: 't1', name: 'x', blankedFields: [{ nodeId: 'n1', fieldName: 'api_key' }, { nodeId: 'n1', fieldName: 'path' }] });
    renderModal({
      flow: { flowId: 'flow-abc', organizationId: 'org-1', description: null, data: { nodes: [{ id: 'n1', data: { componentId: 'test.node', label: 'Call', api_key: 'sk-real', path: '/a' } }], edges: [] } },
      permissions: [{ organizationId: 'org-1', permissions: [PermissionENUM.TEMPLATE_CREATE_ORG] }],
    });
    fireEvent.change(screen.getByLabelText('Name *'), { target: { value: 'Slack Flow' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /save.*template/i })); });
    expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({ variant: 'warning', description: expect.stringMatching(/^Call: path$/i) as string }));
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
            // Flat node: componentId + field values sit directly on data.
            // api_key is SECRET in the manifest → SECRET_LOCKED.
            data: { componentId: 'test.node', api_key: 'sk-real' },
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
            // authHeader is STRING-typed but its value is a Slack token →
            // SECRET_SUSPECTED (pre-blanked). path is ordinary → OPTIONAL.
            data: { componentId: 'test.node', authHeader: 'xoxb-1234567890abcdefghij', path: '/webhooks/incoming' },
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
      organizationId: 'org-1',
      createdBy: CURRENT_USER_ID,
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
      organizationId: 'org-1',
      createdBy: CURRENT_USER_ID,
      aiSummary: 'Syncs orders',
      aiUsageNotes: null,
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
      body: { lockVersion: number; aiSummary?: string; aiUsageNotes?: string };
    };
    expect(updateArg.templateId).toBe('t-conflict');
    // svc clears both when they are left out (web-029-02).
    expect(updateArg.body.aiSummary).toBe('Syncs orders');
    expect(updateArg.body.aiUsageNotes).toBeUndefined();
    // Must forward the REAL optimistic-lock version from the conflicting row,
    // not the hardcoded 0 that never matches TypeORM's @VersionColumn (>=1) and
    // always produced a 409 TEMPLATE_STALE.
    expect(updateArg.body.lockVersion).toBe(7);
  });

  // ── 409 conflict resolution: bucket + ownership ───────────────────────────
  // The conflicting row is resolved client-side because svc's 409 is a bare
  // unique-violation with no templateId. Two things decide which row (if any)
  // may be offered for overwrite: the DB bucket the submit targeted, and
  // authorship. Both are pinned here — the ownership tests in particular are
  // written so that deleting or inverting `existing.createdBy === currentUserId`
  // turns them red (a real user id in the auth mock, an explicit createdBy on
  // every fixture, and a teammate-owned case).

  const conflictError = () => Object.assign(new Error('Conflict'), { response: { status: 409 } });

  describe('409 conflict resolution', () => {
    it('offers overwrite only for a row the current user authored', async () => {
      mockTemplatesList.push({
        templateId: 't-mine',
        name: 'Existing Template',
        description: null,
        updatedAt: new Date('2026-01-01T00:00:00Z'),
        lockVersion: 3,
        organizationId: 'org-1',
        createdBy: CURRENT_USER_ID,
      });
      mockCreateMutate.mockRejectedValueOnce(conflictError());

      renderModal();
      fireEvent.change(screen.getByLabelText('Name *'), { target: { value: 'Existing Template' } });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /save.*template/i }));
      });

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Overwrite' })).toBeInTheDocument();
      });
    });

    it('refuses overwrite and shows "name taken" when the conflicting row belongs to a teammate', async () => {
      mockTemplatesList.push({
        templateId: 't-theirs',
        name: 'Existing Template',
        description: null,
        updatedAt: new Date('2026-01-01T00:00:00Z'),
        lockVersion: 3,
        organizationId: 'org-1',
        createdBy: TEAMMATE_USER_ID,
      });
      mockCreateMutate.mockRejectedValueOnce(conflictError());

      renderModal();
      fireEvent.change(screen.getByLabelText('Name *'), { target: { value: 'Existing Template' } });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /save.*template/i }));
      });

      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(/cannot be overwritten \(you are not the author\)/i);
      });
      expect(screen.queryByRole('button', { name: 'Overwrite' })).not.toBeInTheDocument();
      expect(mockUpdateMutate).not.toHaveBeenCalled();
    });

    it('falls back to "name exists" when the 409 names no row the client can see', async () => {
      mockCreateMutate.mockRejectedValueOnce(conflictError());

      renderModal();
      fireEvent.change(screen.getByLabelText('Name *'), { target: { value: 'Existing Template' } });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /save.*template/i }));
      });

      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(/A template with that name already exists\./i);
      });
      expect(screen.queryByRole('button', { name: 'Overwrite' })).not.toBeInTheDocument();
    });

    // ── Bucket semantics ───────────────────────────────────────────────────
    // uq_template_name_per_scope is UNIQUE (COALESCE("organizationId", NIL), lower(name)):
    // PLATFORM rows (null org) are their own bucket; ORG and COMMUNITY rows
    // share their org's. A same-named row from the OTHER bucket is not the
    // conflicting row and must never reach the scope-agnostic PUT.

    it('does NOT offer a same-named PLATFORM row for an ORG-scoped overwrite', async () => {
      mockTemplatesList.push({
        templateId: 't-platform',
        name: 'Shared Name',
        description: null,
        updatedAt: new Date('2026-01-01T00:00:00Z'),
        lockVersion: 9,
        organizationId: null, // PLATFORM bucket
        createdBy: CURRENT_USER_ID,
      });
      mockCreateMutate.mockRejectedValueOnce(conflictError());

      // ORG-only eligibility → the submit targets the org bucket.
      renderModal();
      fireEvent.change(screen.getByLabelText('Name *'), { target: { value: 'Shared Name' } });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /save.*template/i }));
      });

      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(/A template with that name already exists\./i);
      });
      expect(screen.queryByRole('button', { name: 'Overwrite' })).not.toBeInTheDocument();
      expect(mockUpdateMutate).not.toHaveBeenCalled();
    });

    it('does NOT offer a same-named ORG row for a PLATFORM-scoped overwrite', async () => {
      mockTemplatesList.push({
        templateId: 't-org',
        name: 'Shared Name',
        description: null,
        updatedAt: new Date('2026-01-01T00:00:00Z'),
        lockVersion: 9,
        organizationId: 'org-1', // ORG bucket
        createdBy: CURRENT_USER_ID,
      });
      mockCreateMutate.mockRejectedValueOnce(conflictError());

      // PLATFORM-only eligibility → scope defaults to PLATFORM, orgId undefined.
      renderModal({
        permissions: [{ organizationId: null, permissions: [PermissionENUM.TEMPLATE_CREATE_PLATFORM] }],
      });
      fireEvent.change(screen.getByLabelText('Name *'), { target: { value: 'Shared Name' } });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /save.*template/i }));
      });

      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(/A template with that name already exists\./i);
      });
      expect(screen.queryByRole('button', { name: 'Overwrite' })).not.toBeInTheDocument();
      expect(mockUpdateMutate).not.toHaveBeenCalled();
    });

    it('offers a same-named PLATFORM row when the submit itself is PLATFORM-scoped', async () => {
      mockTemplatesList.push({
        templateId: 't-platform',
        name: 'Shared Name',
        description: null,
        updatedAt: new Date('2026-01-01T00:00:00Z'),
        lockVersion: 9,
        organizationId: null,
        createdBy: CURRENT_USER_ID,
      });
      mockCreateMutate.mockRejectedValueOnce(conflictError());

      renderModal({
        permissions: [{ organizationId: null, permissions: [PermissionENUM.TEMPLATE_CREATE_PLATFORM] }],
      });
      fireEvent.change(screen.getByLabelText('Name *'), { target: { value: 'Shared Name' } });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /save.*template/i }));
      });

      // The submit went out with no orgId (PLATFORM scope, POST /templates)…
      const createArg = mockCreateMutate.mock.calls[0]![0] as { orgId: string | undefined; body: { scope: string } };
      expect(createArg.orgId).toBeUndefined();
      expect(createArg.body.scope).toBe(TemplateScopeENUM.PLATFORM);

      // …and the same-bucket row IS the conflict.
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Overwrite' })).toBeInTheDocument();
      });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Overwrite' }));
      });
      const updateArg = mockUpdateMutate.mock.calls[0]![0] as { templateId: string; body: { lockVersion: number } };
      expect(updateArg.templateId).toBe('t-platform');
      expect(updateArg.body.lockVersion).toBe(9);
    });

    it('does NOT treat an untrimmed stored name as a conflict (lower(name) does not trim)', async () => {
      mockTemplatesList.push({
        templateId: 't-padded',
        name: '  Existing Template  ',
        description: null,
        updatedAt: new Date('2026-01-01T00:00:00Z'),
        lockVersion: 4,
        organizationId: 'org-1',
        createdBy: CURRENT_USER_ID,
      });
      mockCreateMutate.mockRejectedValueOnce(conflictError());

      renderModal();
      fireEvent.change(screen.getByLabelText('Name *'), { target: { value: 'Existing Template' } });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /save.*template/i }));
      });

      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(/A template with that name already exists\./i);
      });
      expect(mockUpdateMutate).not.toHaveBeenCalled();
    });
  });

  // ── TEMPLATE_STALE retry ──────────────────────────────────────────────────

  describe('overwrite against a stale lockVersion', () => {
    function pushOwnedConflict(lockVersion: number, notes: { aiSummary?: string; aiUsageNotes?: string } = {}) {
      mockTemplatesList.push({
        templateId: 't-conflict',
        name: 'Existing Template',
        description: null,
        updatedAt: new Date('2026-01-01T00:00:00Z'),
        lockVersion,
        organizationId: 'org-1',
        createdBy: CURRENT_USER_ID,
        ...notes,
      });
    }

    const staleError = () =>
      Object.assign(new Error('Conflict'), { response: { status: 409, data: { code: 'TEMPLATE_STALE', currentLockVersion: 6, yourLockVersion: 2, latestUpdatedAt: '2026-02-02T00:00:00.000Z', lastUpdatedByUserId: TEAMMATE_USER_ID } } });
    const pressOverwrite = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Overwrite' })); });

    it("keeps a colleague's notes on the second press, and says that they changed (web-924-04)", async () => {
      pushOwnedConflict(2, { aiSummary: 'old summary', aiUsageNotes: 'old notes' });
      await openOverwriteDialog();
      mockUpdateMutate.mockRejectedValueOnce(staleError());
      mockGetTemplate.mockResolvedValueOnce({ ...mockTemplatesList[0], lockVersion: 7, aiSummary: 'old summary', aiUsageNotes: 'their notes' });
      await pressOverwrite();
      expect(mockGetTemplate).toHaveBeenCalledWith('t-conflict');
      expect(mockPush).toHaveBeenLastCalledWith(expect.objectContaining({ title: expect.stringMatching(/changed since you opened/i), description: expect.stringMatching(/notes for Assist changed/) }));
      await pressOverwrite();
      // What was read, not what the refusal said: the notes belong to that version.
      expect(mockUpdateMutate.mock.calls[1]![0].body).toMatchObject({ lockVersion: 7, aiSummary: 'old summary', aiUsageNotes: 'their notes' });
    });

    it('does not overwrite when the changed template cannot be read (web-924-04)', async () => {
      pushOwnedConflict(2, { aiUsageNotes: 'old notes' });
      await openOverwriteDialog();
      mockUpdateMutate.mockRejectedValueOnce(staleError());
      mockGetTemplate.mockRejectedValueOnce(new Error('Boom'));
      await pressOverwrite();
      expect(mockPush).toHaveBeenLastCalledWith(expect.objectContaining({ variant: 'error', title: expect.stringMatching(/could not be loaded/) }));
      await pressOverwrite();
      expect(mockUpdateMutate.mock.calls[1]![0].body.lockVersion).toBe(2);
    });

    async function openOverwriteDialog() {
      mockCreateMutate.mockRejectedValueOnce(conflictError());
      renderModal();
      fireEvent.change(screen.getByLabelText('Name *'), { target: { value: 'Existing Template' } });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /save.*template/i }));
      });
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Overwrite' })).toBeInTheDocument();
      });
    }

    it('adopts the version from a TEMPLATE_STALE 409 so the retry succeeds', async () => {
      pushOwnedConflict(2);
      await openOverwriteDialog();

      // First attempt loses the optimistic-lock race; the template is read again.
      mockGetTemplate.mockResolvedValueOnce({ ...mockTemplatesList[0], lockVersion: 6 });
      mockUpdateMutate.mockRejectedValueOnce(
        Object.assign(new Error('Conflict'), {
          response: {
            status: 409,
            data: {
              code: 'TEMPLATE_STALE',
              currentLockVersion: 6,
              yourLockVersion: 2,
              latestUpdatedAt: '2026-02-02T00:00:00.000Z',
              lastUpdatedByUserId: TEAMMATE_USER_ID,
            },
          },
        }),
      );

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Overwrite' }));
      });

      // Dialog stays open and the user is told why, rather than a generic
      // "failed to overwrite" that leaves the retry looping on version 2.
      expect(screen.getByRole('button', { name: 'Overwrite' })).toBeInTheDocument();
      expect(mockPush).toHaveBeenCalledWith(
        expect.objectContaining({ title: expect.stringMatching(/changed since you opened/i) }),
      );

      // Retry now carries the refreshed version and lands.
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Overwrite' }));
      });

      expect(mockUpdateMutate).toHaveBeenCalledTimes(2);
      const retryArg = mockUpdateMutate.mock.calls[1]![0] as { body: { lockVersion: number } };
      expect(retryArg.body.lockVersion).toBe(6);
      expect(mockPush).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'success', title: expect.stringMatching(/updated/i) }),
      );
    });

    it('still reports a generic failure for a non-stale overwrite error', async () => {
      pushOwnedConflict(2);
      await openOverwriteDialog();

      mockUpdateMutate.mockRejectedValueOnce(
        Object.assign(new Error('Boom'), { response: { status: 500 } }),
      );

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Overwrite' }));
      });

      expect(mockPush).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'error', title: 'Failed to overwrite template' }),
      );
    });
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
            data: { componentId: 'test.node', api_key: 'sk-real' },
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
            // db_password is SECRET in the manifest → SECRET_LOCKED ("Always blanked").
            data: { componentId: 'test.node', db_password: 'secret' },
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

    it('selects community only when no notice is left to acknowledge (web-013-04)', () => {
      const [first, second] = [makeConsentNotice(), makeConsentNotice({ noticeId: 'n2', title: 'Second notice' })];
      const gateWith = (notice: PendingConsentNoticeDTO) => ({ ...unblockedGate(), blocked: true, notice, markAcknowledged });
      const markAcknowledged = vi.fn((done: PendingConsentNoticeDTO) => {
        mockGate.mockReturnValue(done.noticeId === 'n1' ? gateWith(second) : unblockedGate());
      });
      mockGate.mockReturnValue(gateWith(first));
      renderModal();
      fireEvent.click(screen.getByRole('radio', { name: /Publish to community/i }));

      fireEvent.click(screen.getByRole('button', { name: /acknowledge/i }));
      // Something the real hook does by itself: the page renders again.
      fireEvent.change(screen.getByLabelText('Name *', { selector: 'input' }), { target: { value: 'A' } });
      expect(screen.getByText('Second notice')).toBeInTheDocument();
      expect(screen.queryByText('Attribution')).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /acknowledge/i }));
      fireEvent.change(screen.getByLabelText('Name *', { selector: 'input' }), { target: { value: 'B' } });
      expect(screen.getByText('Attribution')).toBeInTheDocument();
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
              data: { componentId: 'test.node', api_key: 'sk-real' },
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

    it('does NOT match an untrimmed stored community name against a trimmed submit', async () => {
      mockMyCommunityTemplates.push({ templateId: 'ct-padded', name: '  Community Flow  ' });
      mockPublishCommunityMutate.mockRejectedValueOnce(
        Object.assign(new Error('Conflict'), { response: { status: 409 } }),
      );

      renderModal();
      fireEvent.change(screen.getByLabelText('Name *'), { target: { value: 'Community Flow' } });
      fireEvent.click(screen.getByRole('radio', { name: /Publish to community/i }));

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /save.*template/i }));
      });

      expect(screen.queryByRole('button', { name: /publish update/i })).not.toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent(/A template with that name already exists\./i);
    });

    it('surfaces the reason when the community update itself conflicts, not a generic failure', async () => {
      mockMyCommunityTemplates.push({ templateId: 'ct-conflict', name: 'Community Flow' });
      mockPublishCommunityMutate.mockRejectedValueOnce(
        Object.assign(new Error('Conflict'), { response: { status: 409 } }),
      );
      // svc rejects an update while a previous one is still in review.
      mockPublishUpdateMutate.mockRejectedValueOnce(
        Object.assign(new Error('Conflict'), { response: { status: 409 } }),
      );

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

      expect(mockPush).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: 'error',
          title: expect.stringMatching(/already in review/i),
        }),
      );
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

    // ── index-1-1: consent gate loading / error must not be a silent dead-end ──
    // useConsentGate reports `blocked: true, notice: null` in BOTH its loading
    // branch and its isError fail-closed branch (WEB-BUG-022). The ConsentModal
    // only renders once a notice is present, so without dedicated feedback,
    // clicking "Publish to community" in either state selects nothing and shows
    // nothing. Community must stay unselectable but the user MUST see why.
    describe('consent gate loading / error feedback (index-1-1)', () => {
      function loadingGate() {
        return { loading: true, blocked: true, notice: null, orgId: 'org-1', markAcknowledged: vi.fn() };
      }
      function erroredGate() {
        // isError fail-closed branch: blocked, no notice, and NOT loading.
        return { loading: false, blocked: true, notice: null, orgId: 'org-1', markAcknowledged: vi.fn() };
      }

      it('disables Community and shows a pending indicator while consent is still loading', () => {
        mockGate.mockReturnValue(loadingGate());
        renderModal();

        const communityRadio = screen.getByRole('radio', { name: /Publish to community/i });
        expect(communityRadio).toBeDisabled();
        expect(
          screen.getByText(/Checking community publishing requirements/i),
        ).toBeInTheDocument();
        // The choice never silently flips — Organization stays selected and the
        // attribution fieldset (COMMUNITY-only) stays hidden.
        expect(screen.getByRole('radio', { name: /Organization/i })).toBeChecked();
        expect(screen.queryByText('Attribution')).not.toBeInTheDocument();
      });

      it('disables Community and shows an error when the consent fetch failed (fail-closed)', () => {
        mockGate.mockReturnValue(erroredGate());
        renderModal();

        const communityRadio = screen.getByRole('radio', { name: /Publish to community/i });
        expect(communityRadio).toBeDisabled();
        expect(
          screen.getByText(/Couldn't check community publishing requirements/i),
        ).toBeInTheDocument();
        expect(screen.getByRole('radio', { name: /Organization/i })).toBeChecked();
      });

      it('negative control: an unblocked gate leaves Community enabled with no pending/error feedback', () => {
        // (mockGate already returns unblockedGate() from beforeEach.)
        renderModal();

        expect(screen.getByRole('radio', { name: /Publish to community/i })).not.toBeDisabled();
        expect(screen.queryByText(/Checking community publishing requirements/i)).not.toBeInTheDocument();
        expect(screen.queryByText(/Couldn't check community publishing requirements/i)).not.toBeInTheDocument();
      });
    });
  });
});

describe('SaveAsTemplateModal before the components are loaded', () => {
  it('says that an organization is needed, instead of loading for ever (web-923-03)', () => {
    authState.userPermissions = [{ organizationId: null, permissions: [PermissionENUM.TEMPLATE_CREATE_PLATFORM] }];
    loaded.value = false;
    render(
      <QueryClientProvider client={makeQC()}>
        <MemoryRouter initialEntries={['/flows/new']}><SaveAsTemplateModal open onClose={vi.fn()} flow={{ organizationId: '' }} /></MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getByText(/made from a flow of an organization/)).toBeInTheDocument();
    expect(screen.queryByText(/Loading/)).not.toBeInTheDocument();
    loaded.value = true;
  });

  it('shows no form, and then shows the suspected secrets as always blanked (web-030-06)', () => {
    authState.userPermissions = [];
    loaded.value = false;
    const flow = { flowId: 'f', name: 'F', organizationId: 'org-1', data: { nodes: [{ id: 'n1', data: { componentId: 'test.node', verifyToken: 'hunter2', channel: 'general' } }], edges: [] } } as never;
    const ui = () => (
      <QueryClientProvider client={qc}>
        <MemoryRouter><SaveAsTemplateModal open onClose={vi.fn()} flow={flow} /></MemoryRouter>
      </QueryClientProvider>
    );
    const qc = makeQC();
    const { rerender } = render(ui());
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /save/i })).toBeNull();
    loaded.value = true;
    rerender(ui());
    expect(screen.getByRole('button', { name: /save/i })).toBeInTheDocument();
    expect(screen.getByText('Verify Token')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /Verify Token/, hidden: true })).not.toBeInTheDocument();
    expect(screen.getByText('looks like a secret')).toBeInTheDocument();
  });
});
