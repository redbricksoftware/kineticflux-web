import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { ASSIST_MODELS } from '@/mocks/handlers/assistConfig';
import { AssistOrgConfigPage } from './AssistOrgConfigPage';

vi.mock('@/api/assistConfig', () => ({
  useOrgAssistConfig: vi.fn(),
  useUpdateOrgAssistConfig: vi.fn(),
  useOrgAssistModels: vi.fn(),
  useOrgOllamaModels: vi.fn(),
}));

vi.mock('@/auth/authStore', () => ({
  useAuthStore: vi.fn(),
}));

// The hooks are vi.fn()s (see vi.mock factories above). Type them as loose
// `Mock`s so mockReturnValue can take partial hook results without `any`.
const assistApi = await import('@/api/assistConfig');
const authMod = await import('@/auth/authStore');
const mocks = {
  useOrgAssistConfig: assistApi.useOrgAssistConfig as unknown as Mock,
  useUpdateOrgAssistConfig: assistApi.useUpdateOrgAssistConfig as unknown as Mock,
  useOrgOllamaModels: assistApi.useOrgOllamaModels as unknown as Mock,
  useOrgAssistModels: assistApi.useOrgAssistModels as unknown as Mock,
};
const auth = {
  useAuthStore: authMod.useAuthStore as unknown as Mock,
};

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
      modelId: 'claude-opus-5-6',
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
  mocks.useOrgAssistModels.mockReturnValue({ data: [], isLoading: false });
  // Default: not a platform admin
  auth.useAuthStore.mockImplementation(
    (selector: (s: { hasPermission: (orgId: string | null, perm: string) => boolean }) => unknown) =>
      selector({ hasPermission: () => false }),
  );
});

describe('AssistOrgConfigPage', () => {
  it('renders ErrorState (not a spinner or form) when the config query is in error', () => {
    mocks.useOrgAssistConfig.mockReturnValue({
      data: undefined,
      isPending: false,
      isError: true,
      refetch: vi.fn(),
    });
    render(wrap());
    // No form fields should be visible
    expect(screen.queryByTestId('provider-select')).not.toBeInTheDocument();
    // Loading spinner should not be visible
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    // An error/alert region should be present
    expect(screen.getByRole('alert')).toBeInTheDocument();
    // Retry button should be present
    expect(screen.getByRole('button', { name: /state\.retry|retry/i })).toBeInTheDocument();
  });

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
    // Dialog is present — confirm title key or English text
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(mutate).not.toHaveBeenCalled();
    // Confirm button: i18nKey assist.orgConfig.confirm.confirm (returned as key in test ctx)
    await userEvent.click(screen.getByRole('button', { name: /assist\.orgConfig\.confirm\.confirm|^confirm$/i }));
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

  it('OrgKeyForm: switching to OpenAI lists its models and needs a new key before saving', async () => {
    const mutate = vi.fn().mockResolvedValue(undefined);
    mocks.useUpdateOrgAssistConfig.mockReturnValue({ mutateAsync: mutate });
    mocks.useOrgAssistModels.mockReturnValue({ data: ASSIST_MODELS, isLoading: false });
    const user = userEvent.setup();
    render(wrap());
    const modelValues = () =>
      within(screen.getByTestId('model-select'))
        .getAllByRole('option')
        .map((o) => (o as HTMLOptionElement).value);
    expect(modelValues()).toEqual(['', 'claude-fable-5-2', 'claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5']);

    await user.selectOptions(screen.getByTestId('provider-select'), 'OPENAI');
    expect(modelValues()).toEqual(['', 'gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna']);
    await user.selectOptions(screen.getByTestId('model-select'), 'gpt-6.2-sol');
    // The saved key is an Anthropic one: not shown as usable, and not enough to save.
    const save = screen.getByRole('button', { name: /save/i });
    expect(save).toBeDisabled();
    await user.type(screen.getByTestId('apikey-input'), 'sk-openai');
    await user.click(save);
    expect(mutate).toHaveBeenCalledWith(expect.objectContaining({ provider: 'OPENAI', modelId: 'gpt-6.2-sol', apiKey: 'sk-openai' }));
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

  it('OrgKeyForm: shows autonomyMaxSelfDrivenRuns value in runs field', () => {
    mocks.useOrgAssistConfig.mockReturnValue({
      data: {
        mode: 'ORG_KEY',
        provider: 'ANTHROPIC',
        modelId: 'claude-opus-5-6',
        hasApiKey: true,
        updatedAt: null,
        baseUrl: null,
        autonomyMaxSelfDrivenRuns: 5,
        autonomyMaxLoopWallClockMs: null,
      },
      isLoading: false,
    });
    render(wrap());
    const runsInput = screen.getByTestId('autonomy-runs') as HTMLInputElement;
    expect(runsInput.value).toBe('5');
  });

  it('OrgKeyForm: submits autonomyMaxLoopWallClockMs as ms when seconds entered', async () => {
    mocks.useOrgAssistConfig.mockReturnValue({
      data: {
        mode: 'ORG_KEY',
        provider: 'ANTHROPIC',
        modelId: 'claude-opus-5-6',
        hasApiKey: false,
        updatedAt: null,
        baseUrl: null,
        autonomyMaxSelfDrivenRuns: null,
        autonomyMaxLoopWallClockMs: null,
      },
      isLoading: false,
    });
    const mutate = vi.fn().mockResolvedValue(undefined);
    mocks.useUpdateOrgAssistConfig.mockReturnValue({ mutateAsync: mutate });
    const user = userEvent.setup();
    render(wrap());
    await user.type(screen.getByTestId('autonomy-seconds'), '120');
    await user.click(screen.getByRole('button', { name: /save/i }));
    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        autonomyMaxLoopWallClockMs: 120000,
      }),
    );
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
    expect(screen.getByText('Pick a model before you save.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled();
    await user.selectOptions(screen.getByTestId('model-select'), 'gemma4:latest');
    await user.click(screen.getByRole('button', { name: /save/i }));
    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'OLLAMA',
        baseUrl: 'http://localhost:11434',
        apiKey: undefined,
      }),
    );
  });

  it('OrgKeyForm: another Ollama address needs a model again before it is saved (web-057-01)', async () => {
    mocks.useOrgAssistConfig.mockReturnValue({
      data: { mode: 'ORG_KEY', provider: 'OLLAMA', modelId: 'gemma4:latest', hasApiKey: false, updatedAt: null, baseUrl: 'http://a:1' },
      isLoading: false,
    });
    const user = userEvent.setup();
    render(wrap());
    await user.type(screen.getByTestId('baseurl-input'), '2');
    expect(screen.getByText('Pick a model before you save.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled();
  });

  // WEB-BUG-009: OrgKeyForm's submit handler clears the typed API key
  // unconditionally after `await onSubmit(...)`, relying on the page's
  // onSubmit to rethrow on failure so those success-only side effects never
  // run. Without the rethrow, a failed save showed the error toast but still
  // wiped the typed key.
  it('preserves the typed API key in the input after a failed save (does not wipe it)', async () => {
    const mutate = vi.fn().mockRejectedValue(new Error('save failed'));
    mocks.useUpdateOrgAssistConfig.mockReturnValue({ mutateAsync: mutate });
    const user = userEvent.setup();
    render(wrap());

    await user.click(screen.getByRole('button', { name: /rotate key/i }));
    const apiKeyInput = screen.getByTestId('apikey-input');
    expect(apiKeyInput).toHaveAttribute('autocomplete', 'new-password');
    await user.type(apiKeyInput, 'sk-ant-typed-secret');
    await user.click(screen.getByRole('button', { name: /save/i }));

    await waitFor(() => expect(mutate).toHaveBeenCalled());
    expect(apiKeyInput).toHaveValue('sk-ant-typed-secret');
  });
});
