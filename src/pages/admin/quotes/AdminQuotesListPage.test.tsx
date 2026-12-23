import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { AdminQuotesListPage } from './AdminQuotesListPage';

vi.mock('@/api/proServiceQuotes', () => ({
  proServiceQuotesAdminApi: { list: vi.fn() },
}));

const quotesApi = await import('@/api/proServiceQuotes');
const listMock = quotesApi.proServiceQuotesAdminApi.list as unknown as Mock;

function wrap() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <AdminQuotesListPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('AdminQuotesListPage', () => {
  it('renders an error state when the list fetch rejects (no stuck spinner)', async () => {
    listMock.mockRejectedValue(new Error('boom'));
    render(wrap());
    await waitFor(() =>
      expect(
        screen.getByText("Couldn't load quotes. Please try again."),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
  });

  it('renders the table on success', async () => {
    listMock.mockResolvedValue({
      items: [
        {
          id: 'q-1',
          headlineSummary: 'Admin quote',
          organizationId: 'org-1',
          status: 'OPEN',
          assignedAdminUserId: null,
        },
      ],
      nextCursor: null,
    });
    render(wrap());
    await waitFor(() =>
      expect(screen.getByText('Admin quote')).toBeInTheDocument(),
    );
  });

  it('offers the quotes after the first page (web-033-05)', async () => {
    const quote = (id: string) => ({ id, headlineSummary: `Quote ${id}`, organizationId: 'org-1', status: 'OPEN', assignedAdminUserId: null });
    listMock.mockImplementation(({ cursor }: { cursor?: string }) =>
      Promise.resolve(cursor === 'c1' ? { items: [quote('2')], nextCursor: null } : { items: [quote('1')], nextCursor: 'c1' }),
    );
    render(wrap());
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('Quote 2')).toBeInTheDocument();
    expect(screen.getByText('Quote 1')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });
});
