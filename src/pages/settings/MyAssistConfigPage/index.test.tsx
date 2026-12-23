import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { ASSIST_MODELS } from '@/mocks/handlers/assistConfig';
import { MyAssistConfigPage } from './MyAssistConfigPage';

vi.mock('@/api/assistConfig', () => ({
  useMyAssistConfig: vi.fn(),
  useMyAssistModels: vi.fn(),
  useUpdateMyAssistConfig: vi.fn(),
  useDeleteMyAssistConfig: vi.fn(),
}));

vi.mock('@/stores/alertStore', () => ({
  useAlertStore: vi.fn(),
}));

const assistApi = await import('@/api/assistConfig');
const alertMod = await import('@/stores/alertStore');

const mocks = {
  useMyAssistModels: assistApi.useMyAssistModels as unknown as Mock,
  useMyAssistConfig: assistApi.useMyAssistConfig as unknown as Mock,
  useUpdateMyAssistConfig: assistApi.useUpdateMyAssistConfig as unknown as Mock,
  useDeleteMyAssistConfig: assistApi.useDeleteMyAssistConfig as unknown as Mock,
};
const alertMocks = {
  useAlertStore: alertMod.useAlertStore as unknown as Mock,
};

function wrap(orgId = 'org-1') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[`/organizations/${orgId}/settings/my-assist`]}>
        <Routes>
          <Route
            path="/organizations/:orgId/settings/my-assist"
            element={<MyAssistConfigPage />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const pushAlert = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  mocks.useMyAssistModels.mockReturnValue({ data: ASSIST_MODELS, isLoading: false });
  mocks.useMyAssistConfig.mockReturnValue({
    data: {
      provider: 'ANTHROPIC',
      modelId: 'claude-opus-5-6',
      hasApiKey: true,
      baseUrl: null,
      updatedAt: '2026-06-01T00:00:00Z',
    },
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  });
  mocks.useUpdateMyAssistConfig.mockReturnValue({
    mutateAsync: vi.fn().mockResolvedValue(undefined),
    isPending: false,
  });
  mocks.useDeleteMyAssistConfig.mockReturnValue({
    mutateAsync: vi.fn().mockResolvedValue(undefined),
    isPending: false,
  });
  alertMocks.useAlertStore.mockImplementation(
    (selector: (s: { push: Mock }) => unknown) => selector({ push: pushAlert }),
  );
});

describe('MyAssistConfigPage', () => {
  it('renders "Using your own key" banner when hasApiKey is true', () => {
    render(wrap());
    // i18n key resolves or text appears
    expect(
      screen.getByText(/using your own key|status\.usingOwnKey/i),
    ).toBeInTheDocument();
  });

  it('renders "workspace default" banner when hasApiKey is false and no provider', () => {
    mocks.useMyAssistConfig.mockReturnValue({
      data: { provider: null, modelId: null, hasApiKey: false, baseUrl: null, updatedAt: null },
      isPending: false,
      isError: false,
      refetch: vi.fn(),
    });
    render(wrap());
    expect(
      screen.getByText(/workspace default|status\.usingWorkspaceDefault/i),
    ).toBeInTheDocument();
  });

  it('renders ErrorState when query errors', () => {
    mocks.useMyAssistConfig.mockReturnValue({
      data: undefined,
      isPending: false,
      isError: true,
      refetch: vi.fn(),
    });
    render(wrap());
    expect(screen.queryByTestId('provider-select')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('Save calls useUpdateMyAssistConfig.mutateAsync with form values', async () => {
    const mutateAsync = vi.fn().mockResolvedValue(undefined);
    mocks.useUpdateMyAssistConfig.mockReturnValue({ mutateAsync, isPending: false });
    mocks.useMyAssistConfig.mockReturnValue({
      data: { provider: 'ANTHROPIC', modelId: '', hasApiKey: false, baseUrl: null, updatedAt: null },
      isPending: false,
      isError: false,
      refetch: vi.fn(),
    });
    const user = userEvent.setup();
    render(wrap());

    // Select Anthropic (already selected but change triggers dirty)
    await user.selectOptions(screen.getByTestId('provider-select'), 'ANTHROPIC');

    await user.selectOptions(screen.getByTestId('model-select'), 'claude-opus-5-6');

    // Type an API key
    const apiKeyInput = screen.getByTestId('apikey-input');
    expect(apiKeyInput).toHaveAttribute('autocomplete', 'new-password');
    await user.type(apiKeyInput, 'sk-ant-test123');

    // Submit
    await user.click(screen.getByRole('button', { name: /save|form\.save/i }));

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          provider: 'ANTHROPIC',
          modelId: 'claude-opus-5-6',
          apiKey: 'sk-ant-test123',
          baseUrl: undefined,
        }),
      ),
    );
  });

  it('switching to OpenAI lists its models and needs a new key before saving', async () => {
    const mutateAsync = vi.fn().mockResolvedValue(undefined);
    mocks.useUpdateMyAssistConfig.mockReturnValue({ mutateAsync, isPending: false });
    const user = userEvent.setup();
    render(wrap());

    await user.selectOptions(screen.getByTestId('provider-select'), 'OPENAI');
    expect(
      within(screen.getByTestId('model-select'))
        .getAllByRole('option')
        .map((o) => (o as HTMLOptionElement).value),
    ).toEqual(['', 'gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna']);
    await user.selectOptions(screen.getByTestId('model-select'), 'gpt-6.1-terra');
    const save = screen.getByRole('button', { name: /save|form\.save/i });
    expect(save).toBeDisabled();
    await user.type(screen.getByTestId('apikey-input'), 'sk-openai');
    await user.click(save);
    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith({ provider: 'OPENAI', modelId: 'gpt-6.1-terra', apiKey: 'sk-openai', baseUrl: undefined }),
    );
  });

  it('Remove calls useDeleteMyAssistConfig.mutateAsync', async () => {
    const mutateAsync = vi.fn().mockResolvedValue(undefined);
    mocks.useDeleteMyAssistConfig.mockReturnValue({ mutateAsync, isPending: false });
    const user = userEvent.setup();
    render(wrap());

    await user.click(screen.getByTestId('remove-button'));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalled());
  });

  it('shows Remove button only when hasApiKey is true', () => {
    render(wrap());
    expect(screen.getByTestId('remove-button')).toBeInTheDocument();
  });

  it('hides Remove button when hasApiKey is false and no provider', () => {
    mocks.useMyAssistConfig.mockReturnValue({
      data: { provider: null, modelId: null, hasApiKey: false, baseUrl: null, updatedAt: null },
      isPending: false,
      isError: false,
      refetch: vi.fn(),
    });
    render(wrap());
    expect(screen.queryByTestId('remove-button')).not.toBeInTheDocument();
  });

  it('hides API key input and shows baseUrl input when Ollama is selected', async () => {
    mocks.useMyAssistConfig.mockReturnValue({
      data: { provider: 'ANTHROPIC', modelId: '', hasApiKey: false, baseUrl: null, updatedAt: null },
      isPending: false,
      isError: false,
      refetch: vi.fn(),
    });
    const user = userEvent.setup();
    render(wrap());

    await user.selectOptions(screen.getByTestId('provider-select'), 'OLLAMA');

    expect(screen.queryByTestId('apikey-input')).not.toBeInTheDocument();
    expect(screen.getByTestId('baseurl-input')).toBeInTheDocument();
  });

  // WEB-BUG-010: MyAssistKeyForm's submit handler clears the typed API key
  // unconditionally after `await onSubmit(...)`, relying on the page's
  // onSubmit to rethrow on failure so those success-only side effects never
  // run. Without the rethrow, a failed save showed the error toast but still
  // wiped the typed key.
  it('preserves the typed API key in the input after a failed save (does not wipe it)', async () => {
    const mutateAsync = vi.fn().mockRejectedValue(new Error('save failed'));
    mocks.useUpdateMyAssistConfig.mockReturnValue({ mutateAsync, isPending: false });
    const user = userEvent.setup();
    render(wrap());

    await user.click(screen.getByRole('button', { name: /rotate key|apiKey\.rotate/i }));
    const apiKeyInput = screen.getByTestId('apikey-input');
    await user.type(apiKeyInput, 'sk-ant-typed-secret');
    await user.click(screen.getByRole('button', { name: /save|form\.save/i }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalled());
    expect(apiKeyInput).toHaveValue('sk-ant-typed-secret');
  });

  it('i18n keys resolve — title renders non-empty text that is not a raw i18n key', () => {
    // web-34-F4: the previous assertion (getByRole(...) ?? queryByText(...)) was
    // tautological — getByRole throws synchronously when absent so the ?? branch
    // is dead, and toBeTruthy() on an element is always true.
    // Assert that the h1 text is non-empty and does NOT look like a raw key
    // (i.e. it does not contain a dot-namespaced key like "assist.orgConfig.page.title").
    render(wrap());
    const heading = screen.getByRole('heading', { level: 1 });
    const text = heading.textContent ?? '';
    expect(text.length).toBeGreaterThan(0);
    // Raw i18n keys are dot-separated; a translated value should not look like one
    expect(text).not.toMatch(/^[\w]+(\.\w+){2,}$/);
  });
});
