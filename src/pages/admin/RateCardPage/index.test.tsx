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
  // IMPORTANT-2 (Flux B final whole-branch review): this is the org-facing
  // rate card (any org member, no pricing authoring here — see the page's own
  // doc comment) — it renders whatever svc's org-facing proxy returns, which
  // now ALWAYS masks each row's reference provider/modelSlug (svc always
  // passes maskTierServed:true to token-svc's rate-card endpoint). The mocked
  // hook fixture below reflects that masked shape, not the real identity a
  // platform admin would see on the separate FluxPricingPage authoring UI.
  it('renders a row per published tier/version from useCreditRateCard(orgId), using the masked identity orgs actually receive', () => {
    mockUseCreditRateCard.mockReturnValue({
      data: {
        items: [
          {
            tierKey: 'DEEP',
            version: '1.0',
            provider: 'kineticflux',
            modelSlug: 'kf-tier:DEEP 1.0',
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
    expect(screen.getByText('kf-tier:DEEP 1.0')).toBeInTheDocument();
    expect(screen.getByText('440')).toBeInTheDocument();
    expect(screen.getByText('88')).toBeInTheDocument();
    expect(screen.getByText('4,400')).toBeInTheDocument();
    expect(screen.getByText('352')).toBeInTheDocument();
    // The separate "provider" column was dropped — under masking every row's
    // provider is the same uninformative 'kineticflux' sentinel, which
    // duplicates nothing useful once modelSlug already reads as an opaque
    // tier+version label. No visible "kineticflux" text anywhere on the page.
    expect(screen.queryByText('kineticflux')).not.toBeInTheDocument();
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
