import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { RateCardPage } from './index';

const mockUseCreditRateCard = vi.fn();

vi.mock('@/api/flux/useFluxPricing', () => ({
  useCreditRateCard: (orgId: string | undefined) => mockUseCreditRateCard(orgId),
}));

function wrapper({ children }: { children: React.ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/organizations/org-1/settings/flux-rate-card']}>
        <Routes>
          <Route path="/organizations/:orgId/settings/flux-rate-card" element={children} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('RateCardPage', () => {
  it('renders a row per published tier/version from useCreditRateCard(orgId)', () => {
    mockUseCreditRateCard.mockReturnValue({
      data: {
        items: [
          {
            tierKey: 'DEEP',
            version: '1.0',
            provider: 'anthropic',
            modelSlug: 'claude-opus-4-8',
            inPerCredit: 440,
            outPerCredit: 88,
            cacheReadPerCredit: 4400,
            cacheWritePerCredit: 352,
          },
        ],
      },
      isLoading: false,
      isError: false,
    });

    render(<RateCardPage />, { wrapper });

    expect(mockUseCreditRateCard).toHaveBeenCalledWith('org-1');
    expect(screen.getByText('Deep')).toBeInTheDocument();
    expect(screen.getByText('anthropic')).toBeInTheDocument();
    expect(screen.getByText('claude-opus-4-8')).toBeInTheDocument();
    expect(screen.getByText('440')).toBeInTheDocument();
    expect(screen.getByText('88')).toBeInTheDocument();
    expect(screen.getByText('4,400')).toBeInTheDocument();
    expect(screen.getByText('352')).toBeInTheDocument();
  });

  it('shows the empty state when there are no published rate cards', () => {
    mockUseCreditRateCard.mockReturnValue({ data: { items: [] }, isLoading: false, isError: false });

    render(<RateCardPage />, { wrapper });

    expect(screen.getByText(/no published rate cards/i)).toBeInTheDocument();
  });

  it('shows an error state when the rate card fails to load', () => {
    mockUseCreditRateCard.mockReturnValue({ data: undefined, isLoading: false, isError: true });

    render(<RateCardPage />, { wrapper });

    expect(screen.getByRole('alert')).toHaveTextContent(/could not load/i);
  });
});
