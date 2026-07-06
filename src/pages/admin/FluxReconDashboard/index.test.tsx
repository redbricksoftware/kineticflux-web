import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { FluxReconDashboard } from './index';

const mockUseReconciliation = vi.fn();

vi.mock('@/api/flux/useFluxPricing', () => ({
  useReconciliation: (params: unknown) => mockUseReconciliation(params),
}));

function withProviders(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('FluxReconDashboard', () => {
  it('renders realized-margin rows with readable credit/cost/revenue/margin formatting', () => {
    mockUseReconciliation.mockReturnValue({
      data: [
        {
          key: 'DEEP',
          creditsMicro: '2500000',
          costCents: '500',
          revenueMicroCents: '750000000',
          realizedMarginBps: 15_000,
        },
      ],
      isLoading: false,
      isError: false,
    });

    render(withProviders(<FluxReconDashboard />));

    expect(mockUseReconciliation).toHaveBeenCalledWith(
      expect.objectContaining({ groupBy: 'tier', from: undefined, to: undefined }),
    );
    expect(screen.getByText('DEEP')).toBeInTheDocument();
    expect(screen.getByText('2.50')).toBeInTheDocument();
    expect(screen.getByText('$5.00')).toBeInTheDocument();
    expect(screen.getByText('$7.50')).toBeInTheDocument();
    expect(screen.getByText('1.50×')).toBeInTheDocument();
  });

  it('re-queries with the newly selected groupBy', () => {
    mockUseReconciliation.mockReturnValue({ data: [], isLoading: false, isError: false });
    render(withProviders(<FluxReconDashboard />));

    fireEvent.change(screen.getByLabelText(/group by/i), { target: { value: 'org' } });

    expect(mockUseReconciliation).toHaveBeenCalledWith(expect.objectContaining({ groupBy: 'org' }));
  });

  it('shows the empty state when there are no reconciliation rows', () => {
    mockUseReconciliation.mockReturnValue({ data: [], isLoading: false, isError: false });
    render(withProviders(<FluxReconDashboard />));

    expect(screen.getByText(/no reconciliation data/i)).toBeInTheDocument();
  });

  it('shows an error state when reconciliation fails to load', () => {
    mockUseReconciliation.mockReturnValue({ data: undefined, isLoading: false, isError: true });
    render(withProviders(<FluxReconDashboard />));

    expect(screen.getByRole('alert')).toHaveTextContent(/could not load/i);
  });
});
