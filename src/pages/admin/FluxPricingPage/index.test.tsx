import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { FluxPricingPage } from './index';

const mockCreateTierRateMutate = vi.fn();
const mockPublishTierRateMutate = vi.fn();
const mockSetPegMutate = vi.fn();

vi.mock('@/api/flux/useFluxPricing', () => ({
  usePeg: () => ({ data: { creditValueMicroCents: '990000' }, isLoading: false, isError: false }),
  useSetPeg: () => ({ mutate: mockSetPegMutate, isPending: false }),
  useCreateTierRate: () => ({ mutate: mockCreateTierRateMutate, isPending: false }),
  usePublishTierRate: () => ({ mutate: mockPublishTierRateMutate, isPending: false }),
}));

const ANTHROPIC_LLM = { id: 'llm-1', slug: 'anthropic', displayName: 'Anthropic' };

// Same worked example as token-svc's credit-conversion.margin.spec.ts /
// fluxMargin.test.ts — DEEP tier rate vs. an Opus-priced model, at the
// $0.0099 launch peg (990,000 micro-cents).
const OPUS_MODEL = {
  id: 'model-1',
  llmId: 'llm-1',
  slug: 'claude-opus-4-8',
  displayName: 'Claude Opus 4.8',
  isActive: true,
  retiredAt: null,
  currentPrice: {
    id: 'price-1',
    modelId: 'model-1',
    inputMicroCentsPerToken: '1500',
    outputMicroCentsPerToken: '7500',
    cacheWriteMicroCentsPerToken: '1875',
    cacheReadMicroCentsPerToken: '150',
    effectiveFrom: '2026-01-01T00:00:00.000Z',
    effectiveTo: null,
  },
  llm: ANTHROPIC_LLM,
};

const NO_PRICE_MODEL = {
  ...OPUS_MODEL,
  id: 'model-2',
  slug: 'brand-new-model',
  displayName: 'Brand New Model',
  currentPrice: null,
};

vi.mock('@kineticflux/token-svc-ui', () => ({
  useCatalogLlms: () => ({ data: { items: [ANTHROPIC_LLM] }, isLoading: false, isError: false }),
  useCatalogModels: () => ({
    data: { items: [OPUS_MODEL, NO_PRICE_MODEL] },
    isLoading: false,
    isError: false,
  }),
}));

// RequireAuthReady (FU-2 defense-in-depth gate) reads accessToken/isRefreshing
// from the same store — the mock must carry a settled, non-refreshing token or
// FluxPricingPage renders its loading state instead of FluxPricingContent.
vi.mock('@/auth/authStore', () => ({
  useAuthStore: (
    selector: (s: { user: { userId: string }; accessToken: string | null; isRefreshing: boolean }) => unknown,
  ) => selector({ user: { userId: 'user-1' }, accessToken: 'test-token', isRefreshing: false }),
}));

function withProviders(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

function selectModel(modelSlug: string) {
  fireEvent.change(screen.getByLabelText(/^provider$/i), { target: { value: 'anthropic' } });
  fireEvent.change(screen.getByLabelText(/^model$/i), { target: { value: modelSlug } });
}

function fillRates(rates: { in: number; out: number; cacheRead: number; cacheWrite: number }) {
  fireEvent.change(screen.getByLabelText(/input tokens/i), { target: { value: String(rates.in) } });
  fireEvent.change(screen.getByLabelText(/output tokens/i), { target: { value: String(rates.out) } });
  fireEvent.change(screen.getByLabelText(/cache-read tokens/i), {
    target: { value: String(rates.cacheRead) },
  });
  fireEvent.change(screen.getByLabelText(/cache-write tokens/i), {
    target: { value: String(rates.cacheWrite) },
  });
}

describe('FluxPricingPage', () => {
  beforeEach(() => {
    mockCreateTierRateMutate.mockReset();
    mockPublishTierRateMutate.mockReset();
  });

  it('renders the per-column $ cost and bands every column green at the DEEP/Opus worked-example rates', () => {
    render(withProviders(<FluxPricingPage />));
    selectModel(OPUS_MODEL.slug);
    fillRates({ in: 440, out: 88, cacheRead: 4400, cacheWrite: 352 });

    // All four columns cost exactly $0.0066/credit at this rate:price ratio
    // (worked example, credit-core spec §2.3) — flat margin regardless of mix.
    expect(screen.getByTestId('margin-column-input')).toHaveAttribute('data-band', 'green');
    expect(screen.getByTestId('margin-column-input')).toHaveTextContent('$0.0066');
    expect(screen.getByTestId('margin-column-output')).toHaveAttribute('data-band', 'green');
    expect(screen.getByTestId('margin-column-output')).toHaveTextContent('$0.0066');
    expect(screen.getByTestId('margin-column-cacheRead')).toHaveAttribute('data-band', 'green');
    expect(screen.getByTestId('margin-column-cacheWrite')).toHaveAttribute('data-band', 'green');
  });

  it('bands a column red when its cost exceeds the peg (losing money)', () => {
    render(withProviders(<FluxPricingPage />));
    selectModel(OPUS_MODEL.slug);
    // outPerCredit=200 -> cost = 200 * 7500 = 1,500,000 micro-cents > the
    // 990,000 micro-cent peg — the column is underwater.
    fillRates({ in: 440, out: 200, cacheRead: 4400, cacheWrite: 352 });

    expect(screen.getByTestId('margin-column-output')).toHaveAttribute('data-band', 'red');
  });

  it('bands a fat-fingered (>3x) column amber', () => {
    render(withProviders(<FluxPricingPage />));
    selectModel(OPUS_MODEL.slug);
    // outPerCredit=8 -> cost = 60,000; margin = 990,000/60,000 = 16.5x (>3x ceiling).
    fillRates({ in: 440, out: 8, cacheRead: 4400, cacheWrite: 352 });

    expect(screen.getByTestId('margin-column-output')).toHaveAttribute('data-band', 'amber');
  });

  it('bands a below-floor (but not underwater) column amber', () => {
    render(withProviders(<FluxPricingPage />));
    selectModel(OPUS_MODEL.slug);
    // outPerCredit=120 -> cost = 900,000 (< 990,000 peg, not red) but margin
    // = 990,000/900,000 = 1.1x = 11,000 bps, under the 12,000 bps floor.
    fillRates({ in: 440, out: 120, cacheRead: 4400, cacheWrite: 352 });

    expect(screen.getByTestId('margin-column-output')).toHaveAttribute('data-band', 'amber');
  });

  it('disables Publish and shows "no price on file" when the selected model has no catalog price', () => {
    render(withProviders(<FluxPricingPage />));
    selectModel(NO_PRICE_MODEL.slug);
    fillRates({ in: 440, out: 88, cacheRead: 4400, cacheWrite: 352 });

    expect(screen.getByRole('button', { name: /^publish$/i })).toBeDisabled();
    expect(screen.getByText(/no price on file/i)).toBeInTheDocument();
    // No price on file means cost/margin is uncomputable — no band grid renders.
    expect(screen.queryByTestId('margin-column-input')).not.toBeInTheDocument();
  });

  it('keeps Publish disabled for a priced model until a draft has been saved', () => {
    render(withProviders(<FluxPricingPage />));
    selectModel(OPUS_MODEL.slug);
    fillRates({ in: 440, out: 88, cacheRead: 4400, cacheWrite: 352 });

    expect(screen.getByRole('button', { name: /^publish$/i })).toBeDisabled();
  });

  it('enables Publish once useCreateTierRate() has saved a draft for a priced model', () => {
    mockCreateTierRateMutate.mockImplementation((_body, opts: { onSuccess: (r: { id: string }) => void }) => {
      opts.onSuccess({ id: 'draft-1' });
    });
    render(withProviders(<FluxPricingPage />));
    selectModel(OPUS_MODEL.slug);
    fillRates({ in: 440, out: 88, cacheRead: 4400, cacheWrite: 352 });

    fireEvent.click(screen.getByRole('button', { name: /save draft/i }));

    expect(mockCreateTierRateMutate).toHaveBeenCalledWith(
      expect.objectContaining({
        tierKey: 'SWIFT',
        provider: 'anthropic',
        modelSlug: OPUS_MODEL.slug,
        inPerCredit: 440,
        outPerCredit: 88,
        cacheReadPerCredit: 4400,
        cacheWritePerCredit: 352,
      }),
      expect.anything(),
    );
    expect(screen.getByRole('button', { name: /^publish$/i })).not.toBeDisabled();
  });

  // Drive the full save-draft → publish happy path so the post-publish
  // assertions (readout shown, re-publish blocked, readout cleared on edit)
  // share one setup.
  function mockPublishHappyPath() {
    mockCreateTierRateMutate.mockImplementation((_body, opts: { onSuccess: (r: { id: string }) => void }) => {
      opts.onSuccess({ id: 'draft-1' });
    });
    mockPublishTierRateMutate.mockImplementation(
      (_args: unknown, opts: { onSuccess: (r: unknown) => void }) => {
        opts.onSuccess({
          rate: { id: 'draft-1', status: 'PUBLISHED' },
          marginReadout: {
            costPerCreditMicroCents: { input: 660_000, output: 660_000, cacheRead: 660_000, cacheWrite: 660_000 },
            perTypeMarginBps: { input: 15_000, output: 15_000, cacheRead: 15_000, cacheWrite: 15_000 },
            blendedMarginBps: 15_000,
            hasPrice: true,
          },
        });
      },
    );
  }

  function publishOnce() {
    selectModel(OPUS_MODEL.slug);
    fillRates({ in: 440, out: 88, cacheRead: 4400, cacheWrite: 352 });
    fireEvent.click(screen.getByRole('button', { name: /save draft/i }));
    fireEvent.click(screen.getByRole('button', { name: /^publish$/i }));
  }

  it('shows the server-confirmed margin readout after publishing', () => {
    mockPublishHappyPath();
    render(withProviders(<FluxPricingPage />));
    publishOnce();

    expect(mockPublishTierRateMutate).toHaveBeenCalledWith(
      { id: 'draft-1', publishedBy: 'user-1' },
      expect.anything(),
    );
    expect(screen.getByTestId('server-margin-readout')).toHaveTextContent('1.50×');
  });

  it('disables Publish again after a successful publish (draftId cleared) while still showing the readout', () => {
    mockPublishHappyPath();
    render(withProviders(<FluxPricingPage />));
    publishOnce();

    // A published rate is immutable — the button must be disabled so a stray
    // re-click can't re-POST publish for the already-published id.
    expect(screen.getByRole('button', { name: /^publish$/i })).toBeDisabled();
    // …but the confirmed readout for the rate just published stays visible.
    expect(screen.getByTestId('server-margin-readout')).toBeInTheDocument();
  });

  it('clears the stale server readout when a rate input changes after publishing', () => {
    mockPublishHappyPath();
    render(withProviders(<FluxPricingPage />));
    publishOnce();
    expect(screen.getByTestId('server-margin-readout')).toBeInTheDocument();

    // Editing any authoring input makes the confirmed readout describe a rate
    // that's no longer on screen — it must disappear.
    fireEvent.change(screen.getByLabelText(/input tokens/i), { target: { value: '500' } });

    expect(screen.queryByTestId('server-margin-readout')).not.toBeInTheDocument();
  });
});
