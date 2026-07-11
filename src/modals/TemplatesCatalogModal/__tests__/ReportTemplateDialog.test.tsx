import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/renderWithProviders';
import { makeAxiosError } from '@/test/makeAxiosError';

// ── Alert store — assert on the pushed toast without exercising the real
// zustand store's timer/dismiss machinery (already unit-tested elsewhere). ──

const mockPush = vi.fn();
vi.mock('@/stores/alertStore', () => ({
  useAlertStore: (sel: (s: { push: typeof mockPush }) => unknown) => sel({ push: mockPush }),
}));

// ── Task-11 report hook ──────────────────────────────────────────────────

const mockReportMutateAsync = vi.fn();
vi.mock('@/api/communityTemplates/useCommunityTemplateActions', () => ({
  useReportCommunityTemplate: () => ({ mutateAsync: mockReportMutateAsync, isPending: false }),
}));

import { ReportTemplateDialog } from '../ReportTemplateDialog';

const defaultProps = {
  open: true,
  onClose: vi.fn(),
  orgId: 'org-1',
  templateId: 't1',
};

beforeEach(() => {
  vi.clearAllMocks();
  mockReportMutateAsync.mockResolvedValue(undefined);
});

describe('ReportTemplateDialog', () => {
  it('renders the 5 localized reason options', () => {
    renderWithProviders(<ReportTemplateDialog {...defaultProps} />);

    const select = screen.getByLabelText('Reason');
    const options = within(select).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual([
      'Malicious or unsafe',
      "Broken / doesn't work",
      'Inappropriate content',
      'Exposes personal data',
      'Other',
    ]);
  });

  it('submit calls report with {reason, note}', async () => {
    renderWithProviders(<ReportTemplateDialog {...defaultProps} />);

    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'BROKEN' } });
    fireEvent.change(screen.getByLabelText('Details (optional)'), { target: { value: 'Fails on step 2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }));

    await waitFor(() => {
      expect(mockReportMutateAsync).toHaveBeenCalledWith({
        orgId: 'org-1',
        templateId: 't1',
        body: { reason: 'BROKEN', note: 'Fails on step 2' },
      });
    });
  });

  it('submit omits note when left blank', async () => {
    renderWithProviders(<ReportTemplateDialog {...defaultProps} />);

    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }));

    await waitFor(() => {
      expect(mockReportMutateAsync).toHaveBeenCalledWith({
        orgId: 'org-1',
        templateId: 't1',
        body: { reason: 'MALICIOUS', note: undefined },
      });
    });
  });

  it('409 shows the already-reported message and keeps the dialog open', async () => {
    mockReportMutateAsync.mockRejectedValueOnce(makeAxiosError(409));
    const onClose = vi.fn();
    renderWithProviders(<ReportTemplateDialog {...defaultProps} onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }));

    await waitFor(() => {
      expect(
        screen.getByText('You already have an open report for this template.'),
      ).toBeInTheDocument();
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('success shows a confirmation toast and closes the dialog', async () => {
    const onClose = vi.fn();
    renderWithProviders(<ReportTemplateDialog {...defaultProps} onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }));

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith({
        variant: 'success',
        title: 'Report submitted — thank you.',
      });
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders nothing when closed', () => {
    renderWithProviders(<ReportTemplateDialog {...defaultProps} open={false} />);
    expect(screen.queryByLabelText('Reason')).not.toBeInTheDocument();
  });
});
