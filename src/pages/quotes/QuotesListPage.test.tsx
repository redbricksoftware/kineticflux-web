import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { QuotesListPage } from './QuotesListPage';

vi.mock('@/api/proServiceQuotes', () => ({
  proServiceQuotesApi: { list: vi.fn() },
}));
vi.mock('@/auth/useActiveOrgId', () => ({ useActiveOrgId: vi.fn() }));

const quotesApi = await import('@/api/proServiceQuotes');
const orgMod = await import('@/auth/useActiveOrgId');
const listMock = quotesApi.proServiceQuotesApi.list as unknown as Mock;
const useActiveOrgId = orgMod.useActiveOrgId as unknown as Mock;

function wrap() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <QuotesListPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  useActiveOrgId.mockReturnValue('org-1');
});

describe('QuotesListPage', () => {
  it('renders an error state when the list fetch rejects (no stuck spinner)', async () => {
    listMock.mockRejectedValue(new Error('boom'));
    render(wrap());
    await waitFor(() =>
      expect(
        screen.getByText("Couldn't load your quotes. Please try again."),
      ).toBeInTheDocument(),
    );
    // The "loading" placeholder must not persist.
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
  });

  it('renders the table on success', async () => {
    listMock.mockResolvedValue({
      items: [
        {
          id: 'q-1',
          headlineSummary: 'My quote',
          status: 'OPEN',
          submittedAt: new Date().toISOString(),
          estimatedMinutesLow: 10,
          estimatedMinutesHigh: 20,
        },
      ],
      nextCursor: null,
    });
    render(wrap());
    await waitFor(() =>
      expect(screen.getByText('My quote')).toBeInTheDocument(),
    );
  });

  it('goes on after the first page (web-005-07)', async () => {
    const quote = (id: string) => ({ id, headlineSummary: `Quote ${id}`, status: 'OPEN', submittedAt: new Date().toISOString(), estimatedMinutesLow: 1, estimatedMinutesHigh: 2 });
    listMock.mockImplementation((_org: string, { cursor }: { cursor?: string }) =>
      Promise.resolve(cursor === 'c-2' ? { items: [quote('51')], nextCursor: null } : { items: [quote('1')], nextCursor: 'c-2' }));
    render(wrap());
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('Quote 51')).toBeInTheDocument();
    expect(screen.getByText('Quote 1')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
  });
});
