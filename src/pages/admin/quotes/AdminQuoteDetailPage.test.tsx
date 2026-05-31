import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { AdminQuoteDetailPage } from './AdminQuoteDetailPage';

vi.mock('@/api/proServiceQuotes', () => ({
  proServiceQuotesAdminApi: { get: vi.fn(), patch: vi.fn() },
}));
vi.mock('@/stores/alertStore', () => ({ useAlertStore: { getState: vi.fn() } }));

const quotesApi = await import('@/api/proServiceQuotes');
const alertMod = await import('@/stores/alertStore');

const getMock = quotesApi.proServiceQuotesAdminApi.get as unknown as Mock;
const patchMock = quotesApi.proServiceQuotesAdminApi.patch as unknown as Mock;
const alertGetState = (alertMod.useAlertStore as unknown as { getState: Mock })
  .getState;
const pushMock = vi.fn();

function wrap() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/admin/quotes/q-1']}>
        <Routes>
          <Route path="/admin/quotes/:id" element={<AdminQuoteDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const OPEN_QUOTE = {
  id: 'q-1',
  headlineSummary: 'Admin quote',
  status: 'OPEN',
  organizationId: 'org-1',
  organizationName: 'Acme',
  estimatedMinutesLow: 10,
  estimatedMinutesHigh: 20,
  narrative: 'narrative',
  adminNotes: '',
};

beforeEach(() => {
  vi.clearAllMocks();
  alertGetState.mockReturnValue({ push: pushMock });
});

describe('AdminQuoteDetailPage', () => {
  it('renders an error state when the fetch rejects (no perpetual spinner)', async () => {
    getMock.mockRejectedValue(new Error('boom'));
    render(wrap());
    await waitFor(() =>
      expect(
        screen.getByText("Couldn't load this quote. Please try again."),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
    expect(screen.getByText('Back to quotes')).toBeInTheDocument();
  });

  it('surfaces a toast when a status transition fails', async () => {
    getMock.mockResolvedValue(OPEN_QUOTE);
    patchMock.mockRejectedValue(new Error('transition failed'));
    render(wrap());
    await waitFor(() =>
      expect(screen.getByText('Mark in-progress')).toBeInTheDocument(),
    );
    await userEvent.click(screen.getByText('Mark in-progress'));
    await waitFor(() =>
      expect(pushMock).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'error' }),
      ),
    );
  });

  it('surfaces a toast when saving admin notes fails', async () => {
    getMock.mockResolvedValue(OPEN_QUOTE);
    patchMock.mockRejectedValue(new Error('save failed'));
    render(wrap());
    await waitFor(() =>
      expect(screen.getByText('Save admin notes')).toBeInTheDocument(),
    );
    await userEvent.click(screen.getByText('Save admin notes'));
    await waitFor(() =>
      expect(pushMock).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'error' }),
      ),
    );
  });
});
