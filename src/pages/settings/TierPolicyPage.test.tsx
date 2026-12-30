import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { makeAxiosError } from '@/test/makeAxiosError';
import { TierPolicyPage } from './TierPolicyPage';

vi.mock('@/api/tiers/useTierRegistry', () => ({
  useTierOrgConfig: vi.fn(),
  useUpdateTierOrgConfig: vi.fn(),
  usePublishedTiers: vi.fn(),
}));

vi.mock('@redbricksoftware/token-svc-ui', () => ({
  usePublicCatalogLlms: vi.fn(),
}));

vi.mock('@/stores/alertStore', () => ({
  useAlertStore: vi.fn(),
}));

const tierApi = await import('@/api/tiers/useTierRegistry');
const tokenSvcUi = await import('@redbricksoftware/token-svc-ui');
const alertMod = await import('@/stores/alertStore');

const mocks = {
  useTierOrgConfig: tierApi.useTierOrgConfig as unknown as Mock,
  useUpdateTierOrgConfig: tierApi.useUpdateTierOrgConfig as unknown as Mock,
  usePublishedTiers: tierApi.usePublishedTiers as unknown as Mock,
  usePublicCatalogLlms: tokenSvcUi.usePublicCatalogLlms as unknown as Mock,
  useAlertStore: alertMod.useAlertStore as unknown as Mock,
};

function wrap(orgId = 'org-1') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[`/organizations/${orgId}/settings/tier-policy`]}>
        <Routes>
          <Route path="/organizations/:orgId/settings/tier-policy" element={<TierPolicyPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const pushAlert = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  mocks.usePublicCatalogLlms.mockReturnValue({
    data: {
      items: [
        { id: '1', slug: 'anthropic', displayName: 'Anthropic' },
        { id: '2', slug: 'openai', displayName: 'OpenAI' },
        { id: '3', slug: 'google', displayName: 'Google' },
      ],
    },
    isLoading: false,
  });
  mocks.useTierOrgConfig.mockReturnValue({
    data: { providerAllowlist: ['anthropic', 'openai', 'google'], modelDisclosure: false, updatedAt: null },
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  });
  mocks.usePublishedTiers.mockReturnValue({
    data: {
      items: [{ tierKey: 'FOCUS', version: '1', usable: true,
          servableCapabilities: {}, slaProfile: {} }],
      nextCursor: null,
    },
  });
  mocks.useUpdateTierOrgConfig.mockReturnValue({
    mutateAsync: vi.fn().mockResolvedValue({
      providerAllowlist: ['anthropic', 'openai', 'google'],
      modelDisclosure: false,
      updatedAt: null,
    }),
    isPending: false,
  });
  mocks.useAlertStore.mockImplementation((selector: (s: { push: Mock }) => unknown) =>
    selector({ push: pushAlert }),
  );
});

describe('TierPolicyPage', () => {
  it('lists providers with toggles reflecting the current allowlist', () => {
    render(wrap());
    expect(screen.getByRole('checkbox', { name: /anthropic/i })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /openai/i })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /google/i })).toBeChecked();
  });

  it('reflects a provider absent from the allowlist as unchecked', () => {
    mocks.useTierOrgConfig.mockReturnValue({
      data: { providerAllowlist: ['anthropic'], modelDisclosure: false, updatedAt: null },
      isPending: false,
      isError: false,
      refetch: vi.fn(),
    });
    render(wrap());
    expect(screen.getByRole('checkbox', { name: /anthropic/i })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /openai/i })).not.toBeChecked();
  });

  it('lets one provider be enough, and disables Save when none is left', async () => {
    const user = userEvent.setup();
    render(wrap());
    await user.click(screen.getByRole('checkbox', { name: /openai/i }));
    expect(screen.getByRole('button', { name: /^save$/i })).toBeEnabled();
    await user.click(screen.getByRole('checkbox', { name: /google/i }));
    expect(screen.getByRole('button', { name: /^save$/i })).toBeEnabled();
    await user.click(screen.getByRole('checkbox', { name: /anthropic/i }));

    expect(screen.getByRole('button', { name: /^save$/i })).toBeDisabled();
    expect(screen.getByText('Enable at least one provider, or allow all of them.')).toBeInTheDocument();
  });

  it('surfaces the server 400 message inline when a save would starve a published tier', async () => {
    const mutateAsync = vi.fn().mockRejectedValue(
      makeAxiosError(400, { message: 'Publishing this allowlist would starve tier FOCUS v1' }),
    );
    mocks.useUpdateTierOrgConfig.mockReturnValue({ mutateAsync, isPending: false });
    const user = userEvent.setup();
    render(wrap());

    await user.click(screen.getByRole('checkbox', { name: /openai/i }));
    await user.click(screen.getByRole('button', { name: /^save$/i }));

    expect(await screen.findByText('Publishing this allowlist would starve tier FOCUS v1')).toBeInTheDocument();
  });

  it('toggles disclosure and saves the new value', async () => {
    const mutateAsync = vi.fn().mockResolvedValue({
      providerAllowlist: ['anthropic', 'openai', 'google'],
      modelDisclosure: true,
      updatedAt: null,
    });
    mocks.useUpdateTierOrgConfig.mockReturnValue({ mutateAsync, isPending: false });
    const user = userEvent.setup();
    render(wrap());

    await user.click(screen.getByRole('switch', { name: /reveal served model/i }));
    await user.click(screen.getByRole('button', { name: /^save$/i }));

    await waitFor(() =>
      // Only what was changed.
      expect(mutateAsync).toHaveBeenCalledWith({ modelDisclosure: true }),
    );
  });

  describe('without a restriction, which the server says with an empty list (web-059-01)', () => {
    const mutateAsync = vi.fn().mockResolvedValue({});
    beforeEach(() => {
      mutateAsync.mockClear();
      mocks.useTierOrgConfig.mockReturnValue({ data: { providerAllowlist: [], modelDisclosure: false, updatedAt: null }, isPending: false, isError: false, refetch: vi.fn() });
      mocks.useUpdateTierOrgConfig.mockReturnValue({ mutateAsync, isPending: false });
    });

    it('says that all are allowed, and lets the disclosure be saved alone', async () => {
      const user = userEvent.setup();
      render(wrap());
      expect(screen.getByRole('switch', { name: 'Allow all providers' })).toBeChecked();
      expect(screen.getByText('All providers are allowed')).toBeInTheDocument();
      expect(screen.queryByText(/0 providers remain/)).not.toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      await user.click(screen.getByRole('switch', { name: /reveal served model/i }));
      await user.click(screen.getByRole('button', { name: /^save$/i }));
      expect(mutateAsync).toHaveBeenCalledWith({ modelDisclosure: true });
    });

    it('begins a restriction with every provider ticked', async () => {
      const user = userEvent.setup();
      render(wrap());
      await user.click(screen.getByRole('switch', { name: 'Allow all providers' }));
      await user.click(screen.getByRole('checkbox', { name: /google/i }));
      await user.click(screen.getByRole('button', { name: /^save$/i }));
      expect(mutateAsync).toHaveBeenCalledWith({ providerAllowlist: ['anthropic', 'openai'] });
    });
  });

  it('can lift a restriction again', async () => {
    const mutateAsync = vi.fn().mockResolvedValue({});
    mocks.useUpdateTierOrgConfig.mockReturnValue({ mutateAsync, isPending: false });
    const user = userEvent.setup();
    render(wrap());
    await user.click(screen.getByRole('switch', { name: 'Allow all providers' }));
    await user.click(screen.getByRole('button', { name: /^save$/i }));
    expect(mutateAsync).toHaveBeenCalledWith({ providerAllowlist: [] });
  });

  it('renders ErrorState (not a spinner or the form) when the config query errors', () => {
    mocks.useTierOrgConfig.mockReturnValue({
      data: undefined,
      isPending: false,
      isError: true,
      refetch: vi.fn(),
    });
    render(wrap());
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('i18n keys resolve — title renders non-empty text that is not a raw i18n key', () => {
    render(wrap());
    const heading = screen.getByRole('heading', { level: 1 });
    const text = heading.textContent ?? '';
    expect(text.length).toBeGreaterThan(0);
    expect(text).not.toMatch(/^[\w]+(\.\w+){2,}$/);
  });
});
