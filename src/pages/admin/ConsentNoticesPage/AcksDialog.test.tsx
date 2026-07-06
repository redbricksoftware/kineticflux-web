import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  ConsentGateTypeENUM,
  ConsentAckModeENUM,
  ConsentFrequencyENUM,
  ConsentNoticeStatusENUM,
} from '@kineticflux/shared-dto/enums/consent.enum';
import type { ConsentNotice } from '@kineticflux/shared-dto/consent/consentNotice.entity';

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

const mockUseConsentNoticeAcks = vi.fn();
vi.mock('@/api/admin-consent/useAdminConsentNotices', () => ({
  useConsentNoticeAcks: (...args: unknown[]) => mockUseConsentNoticeAcks(...args),
}));

import { client } from '@/api/client';
import { AcksDialog } from './AcksDialog';

const notice: ConsentNotice = {
  noticeId: 'n1',
  key: 'terms-of-service',
  title: 'Terms of Service',
  body: 'Body text',
  version: 1,
  gateType: ConsentGateTypeENUM.APP_WIDE,
  featureKey: null,
  ackMode: ConsentAckModeENUM.PER_USER,
  minAckRole: null,
  targetRoles: [],
  frequency: ConsentFrequencyENUM.ONCE,
  everyTimeTtlHours: 24,
  status: ConsentNoticeStatusENUM.ACTIVE,
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-01'),
};

function renderDialog() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AcksDialog open onClose={vi.fn()} notice={notice} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  // jsdom has no object-URL implementation.
  URL.createObjectURL = vi.fn(() => 'blob:mock');
  URL.revokeObjectURL = vi.fn();
});

describe('AcksDialog', () => {
  it('exports the full audit — pageSize equals the loaded total, not the server default page', async () => {
    mockUseConsentNoticeAcks.mockReturnValue({
      data: { items: [], total: 137 },
      isLoading: false,
      isError: false,
    });
    vi.mocked(client.get).mockResolvedValue({ data: new Blob(['csv']) });

    renderDialog();
    fireEvent.click(screen.getByRole('button', { name: /export csv/i }));

    await waitFor(() => {
      expect(client.get).toHaveBeenCalledWith(
        '/admin/consent-notices/n1/acknowledgements',
        expect.objectContaining({
          params: { format: 'csv', page: 1, pageSize: 137 },
          responseType: 'blob',
        }),
      );
    });
  });

  it('falls back to a pageSize of at least 1 when the notice has zero acks', async () => {
    mockUseConsentNoticeAcks.mockReturnValue({
      data: { items: [], total: 0 },
      isLoading: false,
      isError: false,
    });
    vi.mocked(client.get).mockResolvedValue({ data: new Blob(['csv']) });

    renderDialog();
    fireEvent.click(screen.getByRole('button', { name: /export csv/i }));

    await waitFor(() => {
      expect(client.get).toHaveBeenCalledWith(
        '/admin/consent-notices/n1/acknowledgements',
        expect.objectContaining({ params: { format: 'csv', page: 1, pageSize: 1 } }),
      );
    });
  });

  it('disables Export CSV while the total is not yet loaded', () => {
    mockUseConsentNoticeAcks.mockReturnValue({ data: undefined, isLoading: true, isError: false });
    renderDialog();
    expect(screen.getByRole('button', { name: /export csv/i })).toBeDisabled();
  });

  it('renders a distinct load-error message instead of the empty state when the query fails', () => {
    mockUseConsentNoticeAcks.mockReturnValue({ data: undefined, isLoading: false, isError: true });
    renderDialog();
    expect(screen.getByText(/couldn.t load acknowledgements/i)).toBeInTheDocument();
    expect(screen.queryByText(/no acknowledgements yet/i)).not.toBeInTheDocument();
  });

  it('renders the empty state when the query succeeds with zero rows', () => {
    mockUseConsentNoticeAcks.mockReturnValue({
      data: { items: [], total: 0 },
      isLoading: false,
      isError: false,
    });
    renderDialog();
    expect(screen.getByText(/no acknowledgements yet/i)).toBeInTheDocument();
  });
});
