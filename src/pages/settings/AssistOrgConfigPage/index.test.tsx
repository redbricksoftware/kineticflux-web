import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { AssistOrgConfigPage } from './AssistOrgConfigPage';

vi.mock('@/api/assistConfig', () => ({
  useOrgAssistConfig: vi.fn(),
  useUpdateOrgAssistConfig: vi.fn(),
  useAssistModels: vi.fn(),
  useOrgOllamaModels: vi.fn(),
}));

vi.mock('@/auth/authStore', () => ({
  useAuthStore: vi.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = vi.mocked(await import('@/api/assistConfig')) as any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mocks = api;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const auth = vi.mocked(await import('@/auth/authStore')) as any;

function wrap(orgId = 'org-1') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[`/organizations/${orgId}/settings/assist`]}>
        <Routes>
          <Route
            path="/organizations/:orgId/settings/assist"
            element={<AssistOrgConfigPage />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  mocks.useOrgAssistConfig.mockReturnValue({
    data: {
      mode: 'ORG_KEY',
      provider: 'ANTHROPIC',
      modelId: 'claude-opus-4-7',
      hasApiKey: true,
      updatedAt: null,
      baseUrl: null,
    },
    isLoading: false,
  });
  mocks.useUpdateOrgAssistConfig.mockReturnValue({
    mutateAsync: vi.fn().mockResolvedValue(undefined),
  });
  mocks.useOrgOllamaModels.mockReturnValue({ data: ['gemma4:latest'], isLoading: false });
  mocks.useAssistModels.mockReturnValue({ data: [], isLoading: false });
  // Default: not a platform admin
  auth.useAuthStore.mockImplementation(
    (selector: (s: { hasPermission: (orgId: string | null, perm: string) => boolean }) => unknown) =>
      selector({ hasPermission: () => false }),
  );
});

describe('AssistOrgConfigPage', () => {
  it('disables PLATFORM_KEY card for org admin when current mode is ORG_KEY', () => {
    render(wrap());
    const card = screen.getByTestId('mode-card-PLATFORM_KEY');
    expect(card).toBeDisabled();
  });

  it('enables PLATFORM_KEY card for platform admin', () => {
    auth.useAuthStore.mockImplementation(
      (selector: (s: { hasPermission: (orgId: string | null, perm: string) => boolean }) => unknown) =>
        selector({ hasPermission: (_orgId: string | null, p: string) => p === 'ASSIST_PLATFORM_CONFIGURE' }),
    );
    render(wrap());
    expect(screen.getByTestId('mode-card-PLATFORM_KEY')).toBeEnabled();
  });

  it('asks for confirmation before sending mode change PATCH', async () => {
    const mutate = vi.fn().mockResolvedValue(undefined);
    mocks.useUpdateOrgAssistConfig.mockReturnValue({ mutateAsync: mutate });
    render(wrap());
    await userEvent.click(screen.getByTestId('mode-card-DISABLED'));
    expect(screen.getByRole('dialog', { name: /confirm assist mode change/i })).toBeInTheDocument();
    expect(mutate).not.toHaveBeenCalled();
    await userEvent.click(screen.getByTestId('confirm-mode-change'));
    await waitFor(() => expect(mutate).toHaveBeenCalledWith({ mode: 'DISABLED' }));
  });

  it('hides org key form when mode is not ORG_KEY', () => {
    mocks.useOrgAssistConfig.mockReturnValue({
      data: { mode: 'PLATFORM_KEY', provider: null, modelId: null, hasApiKey: false, updatedAt: null, baseUrl: null },
      isLoading: false,
    });
    render(wrap());
    expect(screen.queryByText('Organization API Key')).not.toBeInTheDocument();
  });

  it('OrgKeyForm: shows Ollama option in provider dropdown', () => {
    // Setup: mode is ORG_KEY so OrgKeyForm renders
    mocks.useOrgAssistConfig.mockReturnValue({
      data: { mode: 'ORG_KEY', provider: 'ANTHROPIC', modelId: '', hasApiKey: false, updatedAt: null, baseUrl: null },
      isLoading: false,
    });
    render(wrap());
    expect(screen.getByRole('option', { name: /ollama/i })).toBeInTheDocument();
  });

  it('OrgKeyForm: hides API key and shows baseUrl input when Ollama selected', async () => {
    mocks.useOrgAssistConfig.mockReturnValue({
      data: { mode: 'ORG_KEY', provider: 'ANTHROPIC', modelId: '', hasApiKey: false, updatedAt: null, baseUrl: null },
      isLoading: false,
    });
    const user = userEvent.setup();
    render(wrap());
    await user.selectOptions(screen.getByTestId('provider-select'), 'OLLAMA');
    expect(screen.queryByTestId('apikey-input')).not.toBeInTheDocument();
    expect(screen.getByTestId('baseurl-input')).toBeInTheDocument();
  });

  it('OrgKeyForm: submits correct payload when Ollama is selected', async () => {
    mocks.useOrgAssistConfig.mockReturnValue({
      data: { mode: 'ORG_KEY', provider: 'ANTHROPIC', modelId: '', hasApiKey: false, updatedAt: null, baseUrl: null },
      isLoading: false,
    });
    const mutate = vi.fn().mockResolvedValue(undefined);
    mocks.useUpdateOrgAssistConfig.mockReturnValue({ mutateAsync: mutate });
    const user = userEvent.setup();
    render(wrap());
    await user.selectOptions(screen.getByTestId('provider-select'), 'OLLAMA');
    await user.click(screen.getByRole('button', { name: /save/i }));
    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'OLLAMA',
        baseUrl: 'http://localhost:11434',
        apiKey: undefined,
      }),
    );
  });
});
