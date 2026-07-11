import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { InvoiceSummaryDTO } from '@kineticflux/shared-dto/billing/invoiceSummary.dto';
import { InvoiceHistory } from './InvoiceHistory';

vi.mock('@/api/billing/useBilling', () => ({
  useBillingInvoices: vi.fn(),
}));

const billingApi = await import('@/api/billing/useBilling');
const mockUseBillingInvoices = billingApi.useBillingInvoices as unknown as Mock;

function invoice(overrides: Partial<InvoiceSummaryDTO> = {}): InvoiceSummaryDTO {
  return {
    id: 'inv_1',
    number: 'INV-0001',
    status: 'paid',
    amountDueCents: '1999',
    currency: 'usd',
    createdAt: '2026-06-01T00:00:00.000Z',
    hostedInvoiceUrl: 'https://invoice.stripe.com/i/inv_1',
    invoicePdf: 'https://invoice.stripe.com/i/inv_1.pdf',
    ...overrides,
  };
}

describe('InvoiceHistory', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders a loading state while the first page is pending', () => {
    mockUseBillingInvoices.mockReturnValue({ isPending: true, isError: false, data: undefined });
    render(<InvoiceHistory orgId="org-1" />);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('renders an error state with a retry action on failure', async () => {
    const refetch = vi.fn();
    mockUseBillingInvoices.mockReturnValue({ isPending: false, isError: true, data: undefined, refetch });
    render(<InvoiceHistory orgId="org-1" />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: /retry/i }));
    expect(refetch).toHaveBeenCalled();
  });

  it('renders an empty state when there are no invoices', () => {
    mockUseBillingInvoices.mockReturnValue({
      isPending: false,
      isError: false,
      data: { pages: [{ items: [], nextCursor: null }] },
      hasNextPage: false,
    });
    render(<InvoiceHistory orgId="org-1" />);
    expect(screen.getByText(/no invoices yet/i)).toBeInTheDocument();
  });

  it('renders invoice rows with formatted amount, date, status, and a view link', () => {
    mockUseBillingInvoices.mockReturnValue({
      isPending: false,
      isError: false,
      data: { pages: [{ items: [invoice()], nextCursor: null }] },
      hasNextPage: false,
    });
    render(<InvoiceHistory orgId="org-1" />);

    expect(screen.getByText('INV-0001')).toBeInTheDocument();
    expect(screen.getByText('$19.99')).toBeInTheDocument();
    expect(screen.getByText(/paid/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /view/i })).toHaveAttribute(
      'href',
      'https://invoice.stripe.com/i/inv_1',
    );
  });

  it('flattens multiple pages and shows a Load more button when hasNextPage is true', async () => {
    const fetchNextPage = vi.fn();
    mockUseBillingInvoices.mockReturnValue({
      isPending: false,
      isError: false,
      data: {
        pages: [
          { items: [invoice({ id: 'inv_1', number: 'INV-0001' })], nextCursor: 'cursor-2' },
          { items: [invoice({ id: 'inv_2', number: 'INV-0002' })], nextCursor: null },
        ],
      },
      hasNextPage: true,
      isFetchingNextPage: false,
      fetchNextPage,
    });
    render(<InvoiceHistory orgId="org-1" />);

    expect(screen.getByText('INV-0001')).toBeInTheDocument();
    expect(screen.getByText('INV-0002')).toBeInTheDocument();

    const loadMore = screen.getByRole('button', { name: /load more/i });
    await userEvent.setup().click(loadMore);
    expect(fetchNextPage).toHaveBeenCalled();
  });
});
