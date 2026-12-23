import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, within } from '@testing-library/react';
import type { PendingConsentNoticeDTO } from '@kineticflux/shared-dto/consent/consentNotice.dto';
import type {
  CommunityTemplateRowDTO,
  MyCommunityTemplateRowDTO,
} from '@kineticflux/shared-dto/templates/communityTemplate.dto';
import { TemplateReviewStatusENUM } from '@kineticflux/shared-dto/enums/templateReviewStatus.enum';
import { PermissionENUM, TemplateStatusENUM } from '@kineticflux/shared-dto/enums/index';
import { useAuthStore } from '@/auth/authStore';
import { renderWithProviders } from '@/test/renderWithProviders';

// ── useConsentGate mock — CommunityContent gates purely on this hook's
// return shape; useConsentGate's own re-prompt/sentinel logic is unit-tested
// in src/hooks/useConsentGate.test.ts and must NOT be reimplemented here. ──

const mockGate = vi.fn();
vi.mock('@/hooks/useConsentGate', () => ({
  useConsentGate: () => mockGate(),
}));

// ── ConsentModal is rendered for real (not stubbed) so the Cancel/Acknowledge
// wiring between CommunityContent and the shared modal is exercised. Its own
// markdown/role-gating internals have full coverage in ConsentModal.test.tsx,
// so only useAcknowledgeConsent (its network dependency) is mocked here. ──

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

// ── Task-11 community API hooks ─────────────────────────────────────────────

const mockList = vi.fn();
const mockMine = vi.fn();
const mockArchiveMutate = vi.fn();
const mockRateMutate = vi.fn();
const mockUnrateMutate = vi.fn();
const mockReportMutateAsync = vi.fn();

vi.mock('@/api/communityTemplates/useCommunityTemplates', () => ({
  useCommunityTemplates: () => mockList(),
}));
vi.mock('@/api/communityTemplates/useMyCommunityTemplates', () => ({
  useMyCommunityTemplates: () => mockMine(),
}));
vi.mock('@/api/communityTemplates/useCommunityTemplateActions', () => ({
  useArchiveCommunityTemplate: () => ({ mutate: mockArchiveMutate, isPending: false }),
  useRateCommunityTemplate: () => ({ mutate: mockRateMutate, isPending: false }),
  useUnrateCommunityTemplate: () => ({ mutate: mockUnrateMutate, isPending: false }),
  useReportCommunityTemplate: () => ({ mutateAsync: mockReportMutateAsync, isPending: false }),
}));

import { CommunityContent } from '../CommunityContent';

// ── Fixtures ──────────────────────────────────────────────────────────────

function makeNotice(overrides: Partial<PendingConsentNoticeDTO> = {}): PendingConsentNoticeDTO {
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

function makeTemplate(overrides: Partial<CommunityTemplateRowDTO> = {}): CommunityTemplateRowDTO {
  return {
    templateId: 't1',
    name: 'Slack Digest',
    description: 'Summarize channel activity daily.',
    icon: 'Slack',
    gradient: '2',
    categories: [],
    attributionLabel: null,
    installCount: 42,
    thumbsUpCount: 7,
    viewerHasThumbsUp: false,
    approvedAt: '2026-01-01T00:00:00.000Z',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  } as unknown as CommunityTemplateRowDTO;
}

function makeMineRow(overrides: Partial<MyCommunityTemplateRowDTO> = {}): MyCommunityTemplateRowDTO {
  return {
    templateId: 'm1',
    name: 'My Digest',
    description: null,
    status: 'ACTIVE',
    reviewStatus: TemplateReviewStatusENUM.LIVE,
    pendingReviewStatus: null,
    reviewNote: null,
    attribution: 'ANONYMOUS',
    installCount: 3,
    reportCount: 0,
    thumbsUpCount: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  } as unknown as MyCommunityTemplateRowDTO;
}

function acknowledgedGate(overrides: Partial<ReturnType<typeof mockGate>> = {}) {
  return {
    loading: false,
    blocked: false,
    notice: null,
    orgId: 'org-1',
    markAcknowledged: vi.fn(),
    ...overrides,
  };
}

function listResult(items: CommunityTemplateRowDTO[], overrides: Record<string, unknown> = {}) {
  return {
    data: { pages: [{ items, nextCursor: null }] },
    isPending: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    refetch: vi.fn(),
    fetchNextPage: vi.fn(),
    ...overrides,
  };
}

const defaultProps = {
  selectedKey: null as string | null,
  onSelect: vi.fn(),
  onExitCommunity: vi.fn(),
};

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({ userPermissions: [{ organizationId: 'org-1', permissions: [PermissionENUM.TEMPLATE_CREATE_ORG] }] });
  mockList.mockReturnValue(listResult([]));
  mockMine.mockReturnValue({ data: [], isPending: false, isError: false });
});

describe('CommunityContent', () => {
  it('blocked gate renders ConsentModal with the notice; clicking Cancel calls onExitCommunity', () => {
    const notice = makeNotice();
    mockGate.mockReturnValue({
      loading: false,
      blocked: true,
      notice,
      orgId: 'org-1',
      markAcknowledged: vi.fn(),
    });

    renderWithProviders(<CommunityContent {...defaultProps} />);

    expect(screen.getByText('Community Templates')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /go back/i }));
    expect(defaultProps.onExitCommunity).toHaveBeenCalledTimes(1);
  });

  it('blocked gate: acknowledging wires ConsentModal onAcknowledged to gate.markAcknowledged', () => {
    const notice = makeNotice();
    const markAcknowledged = vi.fn();
    mockGate.mockReturnValue({
      loading: false,
      blocked: true,
      notice,
      orgId: 'org-1',
      markAcknowledged,
    });

    renderWithProviders(<CommunityContent {...defaultProps} />);
    fireEvent.click(screen.getByRole('button', { name: /acknowledge/i }));

    expect(mockAckMutate).toHaveBeenCalledWith({ noticeId: 'n1', noticeVersion: 1 });
    expect(markAcknowledged).toHaveBeenCalledTimes(1);
  });

  it('acknowledged (not blocked) → grid renders template cards', () => {
    mockGate.mockReturnValue(acknowledgedGate());
    mockList.mockReturnValue(listResult([makeTemplate()]));

    renderWithProviders(<CommunityContent {...defaultProps} />);

    expect(screen.getByTestId('community-template-card-t1')).toBeInTheDocument();
  });

  it('card shows attributionLabel when present, and the localized fallback when null', () => {
    mockGate.mockReturnValue(acknowledgedGate());
    mockList.mockReturnValue(
      listResult([
        makeTemplate({ templateId: 't1', attributionLabel: 'Acme Corp' }),
        makeTemplate({ templateId: 't2', attributionLabel: null }),
      ]),
    );

    renderWithProviders(<CommunityContent {...defaultProps} />);

    expect(
      within(screen.getByTestId('community-template-card-t1')).getByText(/by Acme Corp/),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('community-template-card-t2')).getByText(/Community member/),
    ).toBeInTheDocument();
  });

  it('card shows install count and thumbs-up count', () => {
    mockGate.mockReturnValue(acknowledgedGate());
    mockList.mockReturnValue(listResult([makeTemplate({ installCount: 42, thumbsUpCount: 7 })]));

    renderWithProviders(<CommunityContent {...defaultProps} />);

    const card = screen.getByTestId('community-template-card-t1');
    expect(within(card).getByText(/42 installs/)).toBeInTheDocument();
    expect(within(card).getByText(/👍 7/)).toBeInTheDocument();
  });

  it('"My organization\'s" toggle renders rows from useMyCommunityTemplates with status badges + reviewNote', () => {
    mockGate.mockReturnValue(acknowledgedGate());
    mockMine.mockReturnValue({
      data: [
        makeMineRow({
          templateId: 'm1',
          name: 'My Digest',
          reviewStatus: TemplateReviewStatusENUM.REJECTED,
          reviewNote: 'Contains a hardcoded API key',
        }),
      ],
      isPending: false,
      isError: false,
    });

    renderWithProviders(<CommunityContent {...defaultProps} />);
    fireEvent.click(screen.getByRole('button', { name: /my organization/i }));

    expect(screen.getByText('My Digest')).toBeInTheDocument();
    expect(screen.getByText('Rejected')).toBeInTheDocument();
    expect(screen.getByText(/Contains a hardcoded API key/)).toBeInTheDocument();
  });

  it('does not offer the list of the organization to who may not publish (web-030-03)', () => {
    useAuthStore.setState({ userPermissions: [{ organizationId: 'org-1', permissions: [PermissionENUM.FLOW_EDIT] }] });
    mockGate.mockReturnValue(acknowledgedGate());
    renderWithProviders(<CommunityContent {...defaultProps} />);
    expect(screen.queryByRole('button', { name: /my organization/i })).not.toBeInTheDocument();
  });

  it('asks before it unpublishes, for that cannot be undone (web-030-05)', () => {
    mockGate.mockReturnValue(acknowledgedGate());
    mockMine.mockReturnValue({ data: [makeMineRow()], isPending: false, isError: false });
    renderWithProviders(<CommunityContent {...defaultProps} />);
    fireEvent.click(screen.getByRole('button', { name: /my organization/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Unpublish' }));
    expect(mockArchiveMutate).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(/My Digest.*cannot be undone/);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Unpublish' }));
    expect(mockArchiveMutate).toHaveBeenCalledWith({ orgId: 'org-1', templateId: 'm1' }, expect.anything());
  });

  it('shows an unpublished template as such, and does not offer to unpublish it again (web-923-01)', () => {
    mockGate.mockReturnValue(acknowledgedGate());
    mockMine.mockReturnValue({
      data: [makeMineRow({ status: TemplateStatusENUM.ARCHIVED, reviewStatus: TemplateReviewStatusENUM.LIVE })],
      isPending: false,
      isError: false,
    });
    renderWithProviders(<CommunityContent {...defaultProps} />);
    fireEvent.click(screen.getByRole('button', { name: /my organization/i }));
    const row = within(screen.getByRole('row', { name: /My Digest/ }));
    expect(row.getByText('Unpublished')).toBeInTheDocument();
    expect(row.queryByText('Live')).not.toBeInTheDocument();
    expect(row.queryByRole('button', { name: 'Unpublish' })).not.toBeInTheDocument();
  });

  it('breaks a long name, so that the other columns stay in view (web-923-02)', () => {
    const name = 'x'.repeat(200);
    mockGate.mockReturnValue(acknowledgedGate());
    mockMine.mockReturnValue({ data: [makeMineRow({ name, reviewNote: 'y'.repeat(200) })], isPending: false, isError: false });
    renderWithProviders(<CommunityContent {...defaultProps} />);
    fireEvent.click(screen.getByRole('button', { name: /my organization/i }));
    // The table does not wrap by itself.
    expect(screen.getByText(name).parentElement).toHaveClass('max-w-md', 'whitespace-normal', 'break-words');
    expect(screen.getByText(/y{200}/).parentElement).toHaveClass('whitespace-normal', 'break-words');
  });

  // ── Task 14: thumb + report card controls ────────────────────────────────

  it('thumbs button reflects viewerHasThumbsUp and toggles rate/unrate for the right template + org', () => {
    mockGate.mockReturnValue(acknowledgedGate());
    mockList.mockReturnValue(
      listResult([
        makeTemplate({ templateId: 't1', viewerHasThumbsUp: false }),
        makeTemplate({ templateId: 't2', viewerHasThumbsUp: true }),
      ]),
    );

    renderWithProviders(<CommunityContent {...defaultProps} />);

    const card1 = screen.getByTestId('community-template-card-t1');
    const thumb1 = within(card1).getByRole('button', { name: 'Thumbs up' });
    expect(thumb1).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(thumb1);
    expect(mockRateMutate).toHaveBeenCalledWith({ orgId: 'org-1', templateId: 't1' });
    expect(mockUnrateMutate).not.toHaveBeenCalled();

    const card2 = screen.getByTestId('community-template-card-t2');
    const thumb2 = within(card2).getByRole('button', { name: 'Remove thumbs up' });
    expect(thumb2).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(thumb2);
    expect(mockUnrateMutate).toHaveBeenCalledWith({ orgId: 'org-1', templateId: 't2' });
  });

  it('clicking the thumbs button or the report action does not select the card', () => {
    mockGate.mockReturnValue(acknowledgedGate());
    mockList.mockReturnValue(listResult([makeTemplate({ templateId: 't1' })]));

    renderWithProviders(<CommunityContent {...defaultProps} />);

    const card = screen.getByTestId('community-template-card-t1');
    fireEvent.click(within(card).getByRole('button', { name: 'Thumbs up' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Report' }));

    expect(defaultProps.onSelect).not.toHaveBeenCalled();
  });

  it('report action opens ReportTemplateDialog', () => {
    mockGate.mockReturnValue(acknowledgedGate());
    mockList.mockReturnValue(listResult([makeTemplate({ templateId: 't1' })]));

    renderWithProviders(<CommunityContent {...defaultProps} />);

    const card = screen.getByTestId('community-template-card-t1');
    fireEvent.click(within(card).getByRole('button', { name: 'Report' }));

    expect(screen.getByText('Report community template')).toBeInTheDocument();
    expect(screen.getByLabelText('Reason')).toBeInTheDocument();
  });
});
