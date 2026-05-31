import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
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
});
