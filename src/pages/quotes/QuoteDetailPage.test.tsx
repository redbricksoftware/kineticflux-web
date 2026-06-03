import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { AxiosError, type AxiosResponse } from 'axios';
import { QuoteDetailPage } from './QuoteDetailPage';

function axiosErrorWithStatus(status: number): AxiosError {
  const err = new AxiosError('Request failed');
  err.response = { status, data: {}, headers: {}, config: err.config ?? ({} as AxiosError['config']), statusText: '' } as AxiosResponse;
  return err;
}

vi.mock('@/api/proServiceQuotes', () => ({
  proServiceQuotesApi: { get: vi.fn(), patch: vi.fn() },
}));
vi.mock('@/auth/useActiveOrgId', () => ({ useActiveOrgId: vi.fn() }));
vi.mock('@/auth/authStore', () => ({ useAuthStore: vi.fn() }));
vi.mock('@/stores/alertStore', () => ({ useAlertStore: { getState: vi.fn() } }));

const quotesApi = await import('@/api/proServiceQuotes');
const orgMod = await import('@/auth/useActiveOrgId');
const authMod = await import('@/auth/authStore');
const alertMod = await import('@/stores/alertStore');

const getMock = quotesApi.proServiceQuotesApi.get as unknown as Mock;
const patchMock = quotesApi.proServiceQuotesApi.patch as unknown as Mock;
const useActiveOrgId = orgMod.useActiveOrgId as unknown as Mock;
const useAuthStore = authMod.useAuthStore as unknown as Mock;
const alertGetState = (alertMod.useAlertStore as unknown as { getState: Mock })
  .getState;
const pushMock = vi.fn();

function wrap() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/quotes/q-1']}>
        <Routes>
          <Route path="/quotes/:id" element={<QuoteDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const OPEN_QUOTE = {
  id: 'q-1',
  headlineSummary: 'My quote',
  status: 'OPEN',
  submittedAt: new Date().toISOString(),
  estimatedMinutesLow: 10,
  estimatedMinutesHigh: 20,
  rateLowPerHour: null,
  rateHighPerHour: null,
  narrative: 'some narrative',
  orgNotes: null,
  requesterUserId: 'user-1',
};

beforeEach(() => {
  vi.clearAllMocks();
  useActiveOrgId.mockReturnValue('org-1');
  useAuthStore.mockImplementation((sel: (s: unknown) => unknown) =>
    sel({ user: { userId: 'user-1' } }),
  );
  alertGetState.mockReturnValue({ push: pushMock });
});

describe('QuoteDetailPage', () => {
  it('renders an error state when the fetch rejects (no perpetual spinner)', async () => {
    getMock.mockRejectedValue(new Error('boom'));
    render(wrap());
    await waitFor(() =>
      expect(
        screen.getByText("Couldn't load this quote. Please try again."),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
    // Back link present for recovery.
    expect(screen.getByText('Back to quotes')).toBeInTheDocument();
  });

  it('renders a distinct not-found state on 404', async () => {
    getMock.mockRejectedValue(axiosErrorWithStatus(404));
    render(wrap());
    await waitFor(() =>
      expect(screen.getByText('Quote not found.')).toBeInTheDocument(),
    );
  });

  it('surfaces a toast when cancel fails', async () => {
    getMock.mockResolvedValue(OPEN_QUOTE);
    patchMock.mockRejectedValue(new Error('cancel failed'));
    render(wrap());
    await waitFor(() =>
      expect(screen.getByText('Cancel my request')).toBeInTheDocument(),
    );
    await userEvent.click(screen.getByText('Cancel my request'));
    await waitFor(() =>
      expect(pushMock).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'error' }),
      ),
    );
  });
});
