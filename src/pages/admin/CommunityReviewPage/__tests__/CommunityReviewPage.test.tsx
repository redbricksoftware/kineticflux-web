import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { TemplateReviewStatusENUM } from '@kineticflux/shared-dto/enums/templateReviewStatus.enum';
import { TemplateAttributionENUM } from '@kineticflux/shared-dto/enums/templateAttribution.enum';
import {
  TemplateReportReasonENUM,
  TemplateReportStatusENUM,
} from '@kineticflux/shared-dto/enums/templateReport.enum';
import type {
  AdminCommunityTemplateRowDTO,
  TemplateReportRowDTO,
} from '@kineticflux/shared-dto/templates/communityTemplate.dto';
import { CommunityReviewPage } from '../CommunityReviewPage';

// Row 1: initial PENDING_REVIEW, carries a FLAGGED scanVerdict with one finding.
const pendingRow: AdminCommunityTemplateRowDTO = {
  templateId: 'tpl-pending-1',
  name: 'Slack Digest Builder',
  description: 'Summarizes channel activity',
  organizationId: 'org-1',
  organizationName: 'Acme Corp',
  publishedByUserId: 'user-1',
  attribution: TemplateAttributionENUM.ORG_NAME,
  reviewStatus: TemplateReviewStatusENUM.PENDING_REVIEW,
  pendingMetadata: null,
  pendingReviewStatus: null,
  scanVerdict: {
    scannerVersion: 1,
    scannedAt: '2026-07-01T00:00:00Z',
    findings: [{ code: 'secret_shaped_value', detail: 'Possible secret in field X' }],
    llm: 'FLAGGED',
  },
  pendingScanVerdict: null,
  reviewNote: null,
  installCount: 0,
  reportCount: 0,
  openReportOrgCount: 0,
  createdAt: '2026-06-01T00:00:00Z',
  updatedAt: '2026-06-01T00:00:00Z',
};

// Row 2: LIVE with a staged update pending review; the update-pending badge
// and the pendingScanVerdict (clean live scan, flagged pending scan) live here.
const liveWithPendingUpdateRow: AdminCommunityTemplateRowDTO = {
  templateId: 'tpl-live-pending-2',
  name: 'CRM Lead Router',
  description: null,
  organizationId: 'org-2',
  organizationName: 'Beta Industries',
  publishedByUserId: 'user-2',
  attribution: TemplateAttributionENUM.ANONYMOUS,
  reviewStatus: TemplateReviewStatusENUM.LIVE,
  pendingMetadata: null,
  pendingReviewStatus: TemplateReviewStatusENUM.PENDING_REVIEW,
  scanVerdict: { scannerVersion: 1, scannedAt: '2026-05-01T00:00:00Z', findings: [], llm: 'CLEAN' },
  pendingScanVerdict: {
    scannerVersion: 2,
    scannedAt: '2026-07-05T00:00:00Z',
    findings: [{ code: 'pii_email', detail: 'Hardcoded email address', nodeId: 'node-9' }],
    llm: 'FLAGGED',
  },
  reviewNote: null,
  installCount: 12,
  reportCount: 3,
  openReportOrgCount: 2,
  createdAt: '2026-05-01T00:00:00Z',
  updatedAt: '2026-07-05T00:00:00Z',
};

// Row 3: SUSPENDED — should show Reinstate, no Approve/Reject/Suspend.
const suspendedRow: AdminCommunityTemplateRowDTO = {
  templateId: 'tpl-suspended-3',
  name: 'Zendesk Escalator',
  description: null,
  organizationId: 'org-3',
  organizationName: 'Gamma LLC',
  publishedByUserId: 'user-3',
  attribution: TemplateAttributionENUM.ORG_NAME,
  reviewStatus: TemplateReviewStatusENUM.SUSPENDED,
  pendingMetadata: null,
  pendingReviewStatus: null,
  scanVerdict: null,
  pendingScanVerdict: null,
  reviewNote: 'Reported for broken auth',
  installCount: 4,
  reportCount: 1,
  openReportOrgCount: 1,
  createdAt: '2026-04-01T00:00:00Z',
  updatedAt: '2026-06-20T00:00:00Z',
};

const initialRows: AdminCommunityTemplateRowDTO[] = [pendingRow, liveWithPendingUpdateRow, suspendedRow];
let queueRows = initialRows;

const reportsFixture: TemplateReportRowDTO[] = [
  {
    reportId: 'report-1',
    templateId: 'tpl-live-pending-2',
    reportedByUserId: 'reporter-1',
    organizationId: 'org-9',
    reason: TemplateReportReasonENUM.MALICIOUS,
    note: 'Looked like it exfiltrates data',
    status: TemplateReportStatusENUM.OPEN,
    resolvedByUserId: null,
    createdAt: '2026-07-06T00:00:00Z',
  },
  {
    reportId: 'report-2',
    templateId: 'tpl-live-pending-2',
    reportedByUserId: 'reporter-2',
    organizationId: 'org-10',
    reason: TemplateReportReasonENUM.BROKEN,
    note: null,
    status: TemplateReportStatusENUM.RESOLVED,
    resolvedByUserId: 'admin-1',
    createdAt: '2026-07-04T00:00:00Z',
  },
];

const mockSuspendMutate = vi.fn();
const mockReinstateMutate = vi.fn();
const mockResolveMutate = vi.fn();
const mockPush = vi.fn();

vi.mock('@/api/adminCommunity/useCommunityReview', () => ({
  useCommunityReviewQueue: () => ({ data: queueRows, isLoading: false, isError: false }),
  useSuspendCommunityTemplate: () => ({ mutate: mockSuspendMutate, isPending: false }),
  useReinstateCommunityTemplate: () => ({ mutate: mockReinstateMutate, isPending: false }),
  useCommunityTemplateReports: (templateId: string | null) => ({
    data: templateId ? reportsFixture : [],
    isLoading: false,
    isError: false,
  }),
  useResolveCommunityTemplateReport: () => ({ mutate: mockResolveMutate, isPending: false }),
}));

vi.mock('@/stores/alertStore', () => ({
  useAlertStore: (selector: (s: { push: typeof mockPush }) => unknown) => selector({ push: mockPush }),
}));

function withProviders(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

const Here = () => useLocation().pathname;

function rowContainerFor(name: string): HTMLElement {
  const cell = screen.getByText(name);
  const row = cell.closest('tr');
  if (!row) throw new Error(`No <tr> ancestor found for "${name}"`);
  return row;
}

beforeEach(() => {
  queueRows = initialRows;
  vi.clearAllMocks();
});

describe('CommunityReviewPage', () => {
  it('renders queue rows: name, publisher org, status badge, open-report-org count', () => {
    render(withProviders(<CommunityReviewPage />));

    expect(screen.getByText('Slack Digest Builder')).toBeInTheDocument();
    expect(screen.getByText('Acme Corp')).toBeInTheDocument();
    expect(screen.getByText('CRM Lead Router')).toBeInTheDocument();
    expect(screen.getByText('Beta Industries')).toBeInTheDocument();
    expect(screen.getByText('Zendesk Escalator')).toBeInTheDocument();
    expect(screen.getByText('Gamma LLC')).toBeInTheDocument();

    // Status badges (translated labels, not raw enum tokens).
    const pendingRowEl = rowContainerFor('Slack Digest Builder');
    expect(within(pendingRowEl).getByText(/pending review/i)).toBeInTheDocument();
    const suspendedRowEl = rowContainerFor('Zendesk Escalator');
    expect(within(suspendedRowEl).getByText(/^suspended$/i)).toBeInTheDocument();

    // Open-report-org count column.
    const liveRowEl = rowContainerFor('CRM Lead Router');
    expect(within(liveRowEl).getByText('2')).toBeInTheDocument();
  });

  it('shows lookalike and invisible characters in the names (web-905-01, web-906-06)', () => {
    queueRows = [{ ...pendingRow, name: 'Slаck', organizationName: 'Ac\u200Bme' }];
    render(withProviders(<CommunityReviewPage />));
    expect(screen.getByText('Sl⟦а U+0430⟧ck')).toBeInTheDocument();
    expect(screen.getByText('Ac⟦U+200B⟧me')).toBeInTheDocument();
  });

  it('scan findings render inside an expandable per-row region (finding code + detail)', async () => {
    render(withProviders(<CommunityReviewPage />));

    const pendingRowEl = rowContainerFor('Slack Digest Builder');
    // Collapsed by default.
    expect(within(pendingRowEl).queryByText(/possible secret in field x/i)).not.toBeInTheDocument();

    const toggle = within(pendingRowEl).getByRole('button', { name: /scan findings/i });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(await within(pendingRowEl).findByText(/secret_shaped_value/i)).toBeInTheDocument();
    expect(within(pendingRowEl).getByText(/possible secret in field x/i)).toBeInTheDocument();
  });

  it('a row with no scan findings shows the empty-findings message when expanded', async () => {
    render(withProviders(<CommunityReviewPage />));

    const suspendedRowEl = rowContainerFor('Zendesk Escalator');
    const toggle = within(suspendedRowEl).getByRole('button', { name: /scan findings/i });
    fireEvent.click(toggle);

    expect(await within(suspendedRowEl).findByText(/no scan findings recorded/i)).toBeInTheDocument();
  });

  it('offers no approval in the list, but the way to the content of the template', async () => {
    render(withProviders(<Routes><Route path="/" element={<CommunityReviewPage />} /><Route path="/admin/community-review/:templateId" element={<Here />} /></Routes>));
    expect(screen.queryByRole('button', { name: /^(approve|reject)$/i })).not.toBeInTheDocument();
    fireEvent.click(within(rowContainerFor('Slack Digest Builder')).getByRole('button', { name: /^review$/i }));
    expect(await screen.findByText('/admin/community-review/tpl-pending-1')).toBeInTheDocument();
  });

  it('suspended row shows Reinstate; pending-update row shows the update-pending badge', () => {
    render(withProviders(<CommunityReviewPage />));

    const suspendedRowEl = rowContainerFor('Zendesk Escalator');
    expect(within(suspendedRowEl).getByRole('button', { name: /reinstate/i })).toBeInTheDocument();
    expect(within(suspendedRowEl).queryByRole('button', { name: /^suspend$/i })).not.toBeInTheDocument();

    const liveRowEl = rowContainerFor('CRM Lead Router');
    expect(within(liveRowEl).getByText(/update pending/i)).toBeInTheDocument();
    expect(within(liveRowEl).getByRole('button', { name: /^suspend$/i })).toBeInTheDocument();
    expect(within(liveRowEl).queryByRole('button', { name: /reinstate/i })).not.toBeInTheDocument();

    const pendingRowEl = rowContainerFor('Slack Digest Builder');
    expect(within(pendingRowEl).queryByText(/update pending/i)).not.toBeInTheDocument();
  });

  it('suspend calls suspend(templateId) after window.confirm', () => {
    window.confirm = vi.fn().mockReturnValue(true);
    render(withProviders(<CommunityReviewPage />));

    const liveRowEl = rowContainerFor('CRM Lead Router');
    fireEvent.click(within(liveRowEl).getByRole('button', { name: /^suspend$/i }));

    expect(mockSuspendMutate).toHaveBeenCalledWith('tpl-live-pending-2', expect.anything());
  });

  it('reinstate calls reinstate(templateId) after window.confirm', () => {
    window.confirm = vi.fn().mockReturnValue(true);
    render(withProviders(<CommunityReviewPage />));

    const suspendedRowEl = rowContainerFor('Zendesk Escalator');
    fireEvent.click(within(suspendedRowEl).getByRole('button', { name: /reinstate/i }));

    expect(mockReinstateMutate).toHaveBeenCalledWith('tpl-suspended-3', expect.anything());
  });

  it('ReportsDialog lists reports with reason/status and a Resolve button per OPEN row', async () => {
    render(withProviders(<CommunityReviewPage />));

    const liveRowEl = rowContainerFor('CRM Lead Router');
    fireEvent.click(within(liveRowEl).getByRole('button', { name: /^reports$/i }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/malicious or unsafe/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/broken.*doesn.t work/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/^open$/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/^resolved$/i)).toBeInTheDocument();

    // Only the OPEN report row gets a Resolve button.
    const resolveButtons = within(dialog).getAllByRole('button', { name: /^resolve$/i });
    expect(resolveButtons).toHaveLength(1);

    fireEvent.click(resolveButtons[0]!);
    await waitFor(() => {
      expect(mockResolveMutate).toHaveBeenCalledWith('report-1', expect.anything());
    });
  });
});
