import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { FluxPricingPage } from './index';

const mockCreateTierRateMutate = vi.fn();
const mockPublishTierRateMutate = vi.fn();
const mockSetPegMutate = vi.fn();

// Mutable catalog + auth holders so individual tests can flip isError / the
// signed-in user without re-mocking the module. The vi.mock factories below
// read these lazily (only when a hook actually runs, i.e. during render), so
// beforeEach can seed them from the module-level fixtures declared further down.
const state = vi.hoisted(() => ({
  llms: undefined as unknown,
  models: undefined as unknown,
  authUserId: 'user-1' as string | null,
}));

vi.mock('@/api/flux/useFluxPricing', () => ({
  usePeg: () => ({ data: { creditValueMicroCents: '990000' }, isLoading: false, isError: false }),
  useSetPeg: () => ({ mutate: mockSetPegMutate, isPending: false }),
  useTierRateDrafts: () => ({ data: [], isPending: false, isError: false }),
  useUpdateTierRateDraft: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteTierRateDraft: () => ({ mutate: vi.fn(), isPending: false }),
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
  slug: 'claude-opus-5-6',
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

// A priced model whose every per-token price is zero — the blended-margin math
// divides the peg revenue by a zero provider cost and returns
// Number.MAX_SAFE_INTEGER, which the form renders as the "∞" (unbounded margin)
// branch.
const ZERO_PRICE_MODEL = {
  ...OPUS_MODEL,
  id: 'model-3',
  slug: 'free-model',
  displayName: 'Free Model',
  currentPrice: {
    ...OPUS_MODEL.currentPrice,
    id: 'price-3',
    modelId: 'model-3',
    inputMicroCentsPerToken: '0',
    outputMicroCentsPerToken: '0',
    cacheWriteMicroCentsPerToken: '0',
    cacheReadMicroCentsPerToken: '0',
  },
};

vi.mock('@redbricksoftware/token-svc-ui', () => ({
  useCatalogLlms: () => state.llms,
  useCatalogModels: () => state.models,
}));

// RequireAuthReady (FU-2 defense-in-depth gate) reads accessToken/isRefreshing
// from the same store — the mock must carry a settled, non-refreshing token or
// FluxPricingPage renders its loading state instead of FluxPricingContent.
vi.mock('@/auth/authStore', () => ({
  useAuthStore: (
    selector: (s: {
      user: { userId: string } | undefined;
      accessToken: string | null;
      isRefreshing: boolean;
    }) => unknown,
  ) =>
    selector({
      user: state.authUserId !== null ? { userId: state.authUserId } : undefined,
      accessToken: 'test-token',
      isRefreshing: false,
    }),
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
    state.llms = { data: { items: [ANTHROPIC_LLM] }, isLoading: false, isError: false };
    state.models = {
      data: { items: [OPUS_MODEL, NO_PRICE_MODEL, ZERO_PRICE_MODEL] },
      isLoading: false,
      isError: false,
    };
    state.authUserId = 'user-1';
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
    mockCreateTierRateMutate.mockImplementation((_body, opts: { onSuccess: (r: { id: string }) => void; onSettled: () => void }) => {
      opts.onSuccess({ id: 'draft-1' });
      opts.onSettled();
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
    mockCreateTierRateMutate.mockImplementation((_body, opts: { onSuccess: (r: { id: string }) => void; onSettled: () => void }) => {
      opts.onSuccess({ id: 'draft-1' });
      opts.onSettled();
    });
    mockPublishTierRateMutate.mockImplementation(
      (_args: unknown, opts: { onSuccess: (r: unknown) => void; onSettled: () => void }) => {
        opts.onSuccess({
          rate: { id: 'draft-1', status: 'PUBLISHED' },
          marginReadout: {
            costPerCreditMicroCents: { input: 660_000, output: 660_000, cacheRead: 660_000, cacheWrite: 660_000 },
            perTypeMarginBps: { input: 15_000, output: 15_000, cacheRead: 15_000, cacheWrite: 15_000 },
            blendedMarginBps: 15_000,
            hasPrice: true,
          },
        });
        opts.onSettled();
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

  // ── Finding 1-1: Publish must never POST a draft whose inputs differ from
  // what's on screen. Saving a draft then editing an authoring input has to
  // re-gate Publish, otherwise a stale rate card ships while the preview shows
  // the edited one.
  it('re-disables Publish when an authoring input changes after a draft is saved (no stale draft ships)', () => {
    mockCreateTierRateMutate.mockImplementation(
      (_body: unknown, opts: { onSuccess: (r: { id: string }) => void; onSettled: () => void }) => {
        opts.onSuccess({ id: 'draft-1' });
        opts.onSettled();
      },
    );
    render(withProviders(<FluxPricingPage />));
    selectModel(OPUS_MODEL.slug);
    fillRates({ in: 440, out: 88, cacheRead: 4400, cacheWrite: 352 });
    fireEvent.click(screen.getByRole('button', { name: /save draft/i }));

    // Right after saving, the on-screen inputs still match the draft → enabled.
    expect(screen.getByRole('button', { name: /^publish$/i })).not.toBeDisabled();

    // Edit a rate: the saved draft now describes a DIFFERENT rate card than
    // what's on screen — Publish must re-gate so it can't ship the stale draft.
    fireEvent.change(screen.getByLabelText(/input tokens/i), { target: { value: '500' } });
    expect(screen.getByRole('button', { name: /^publish$/i })).toBeDisabled();
  });

  // ── Finding 1-2: a decimal typed into a rate field reaches fluxMargin's
  // BigInt() and throws a RangeError during render, white-screening the form.
  it('does not crash and gates the preview when a decimal is typed into a rate field', () => {
    render(withProviders(<FluxPricingPage />));
    selectModel(OPUS_MODEL.slug);
    fillRates({ in: 1.5, out: 88, cacheRead: 4400, cacheWrite: 352 });

    // The form is still on screen (no white-screen crash).
    expect(screen.getByText(/author a tier rate/i)).toBeInTheDocument();
    // The margin preview is gated — a non-integer rate is not previewable.
    expect(screen.queryByTestId('margin-column-input')).not.toBeInTheDocument();
    // …and the admin is told why, rather than the control silently disabling.
    expect(screen.getByText(/positive whole numbers/i)).toBeInTheDocument();
  });

  // ── Finding 1-4: the disabled condition and the click guard must AGREE — a
  // missing publisher previously left the button enabled but the click no-op'd.
  it('keeps Publish disabled when no publisher is signed in, even after a draft is saved', () => {
    state.authUserId = null;
    mockCreateTierRateMutate.mockImplementation(
      (_body: unknown, opts: { onSuccess: (r: { id: string }) => void; onSettled: () => void }) => {
        opts.onSuccess({ id: 'draft-1' });
        opts.onSettled();
      },
    );
    render(withProviders(<FluxPricingPage />));
    selectModel(OPUS_MODEL.slug);
    fillRates({ in: 440, out: 88, cacheRead: 4400, cacheWrite: 352 });
    fireEvent.click(screen.getByRole('button', { name: /save draft/i }));

    expect(screen.getByRole('button', { name: /^publish$/i })).toBeDisabled();
  });

  // ── Finding 1-5: the mutation onError handlers, the danger alert Banner, the
  // models.isError banner, and the ∞ blended-margin branch were never exercised.
  it('surfaces an alert Banner when saving a draft fails (onError path)', () => {
    mockCreateTierRateMutate.mockImplementation(
      (_body: unknown, opts: { onError: (e: unknown) => void; onSettled: () => void }) => {
        opts.onError(new Error('boom'));
        opts.onSettled();
      },
    );
    render(withProviders(<FluxPricingPage />));
    selectModel(OPUS_MODEL.slug);
    fillRates({ in: 440, out: 88, cacheRead: 4400, cacheWrite: 352 });
    fireEvent.click(screen.getByRole('button', { name: /save draft/i }));

    const alert = screen.getByRole('alert');
    expect(alert).toBeInTheDocument();
    expect(alert).toHaveTextContent(/can't reach the server/i);
  });

  it('surfaces an alert Banner when publishing fails (onError path)', () => {
    mockCreateTierRateMutate.mockImplementation(
      (_body: unknown, opts: { onSuccess: (r: { id: string }) => void; onSettled: () => void }) => {
        opts.onSuccess({ id: 'draft-1' });
        opts.onSettled();
      },
    );
    mockPublishTierRateMutate.mockImplementation(
      (_args: unknown, opts: { onError: (e: unknown) => void; onSettled: () => void }) => {
        opts.onError(new Error('boom'));
        opts.onSettled();
      },
    );
    render(withProviders(<FluxPricingPage />));
    selectModel(OPUS_MODEL.slug);
    fillRates({ in: 440, out: 88, cacheRead: 4400, cacheWrite: 352 });
    fireEvent.click(screen.getByRole('button', { name: /save draft/i }));
    fireEvent.click(screen.getByRole('button', { name: /^publish$/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(/can't reach the server/i);
  });

  it('shows the catalog-load-error banner when the model catalog fails to load', () => {
    state.models = { data: undefined, isLoading: false, isError: true };
    render(withProviders(<FluxPricingPage />));

    expect(screen.getByText(/could not load the model catalog/i)).toBeInTheDocument();
  });

  it('renders the blended margin as ∞ for a zero-priced model (unbounded margin branch)', () => {
    render(withProviders(<FluxPricingPage />));
    selectModel(ZERO_PRICE_MODEL.slug);
    fillRates({ in: 440, out: 88, cacheRead: 4400, cacheWrite: 352 });

    // Target the blended-margin line specifically (the per-column cells also
    // render ∞ at a zero price); its textContent is "Blended margin: ∞".
    const blended = screen.getByText(/^blended margin/i);
    expect(blended).toHaveTextContent('∞');
  });

  // ── Finding 1-6 (web half): a failed provider-list load left the dropdown
  // empty with no explanation; mirror the models.isError banner for llms.
  it('shows a provider-load-error banner when the provider list fails to load', () => {
    state.llms = { data: undefined, isLoading: false, isError: true };
    render(withProviders(<FluxPricingPage />));

    expect(screen.getByText(/could not load the provider list/i)).toBeInTheDocument();
  });

  it('takes rates and margins as they are typed, key by key, and saves none that is no number', async () => {
    render(withProviders(<FluxPricingPage />));
    const typeOver = async (label: string, text: string) => {
      const field = screen.getByLabelText(label);
      await userEvent.clear(field);
      if (text) await userEvent.type(field, text);
      expect(field).toHaveValue(text);
    };
    const save = screen.getByRole('button', { name: 'Save draft' });
    await typeOver('Input tokens / credit', '1e3');
    await typeOver('Margin floor (bps)', '-');
    expect(save).toBeDisabled();
    await typeOver('Margin floor (bps)', ''); // was 0 before, a floor that nobody chose
    expect(save).toBeDisabled();
    await typeOver('Margin floor (bps)', '500');
    await userEvent.click(save);
    expect(mockCreateTierRateMutate.mock.lastCall![0]).toMatchObject({ inPerCredit: 1000, marginFloorBps: 500 });
  });
});
