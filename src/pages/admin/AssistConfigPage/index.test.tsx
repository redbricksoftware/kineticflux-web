import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AssistConfigPage } from './index';

vi.mock('@/api/assistConfig', () => ({
  usePlatformAssistConfig: vi.fn(),
  useAssistModels: vi.fn(),
  useUpdatePlatformAssistConfig: vi.fn(),
}));

vi.mock('@/stores/alertStore', () => ({
  useAlertStore: vi.fn(() => vi.fn()),
}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mocks = vi.mocked(await import('@/api/assistConfig')) as any;

function wrap(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{ui}</QueryClientProvider>;
}

beforeEach(() => {
  mocks.usePlatformAssistConfig.mockReturnValue({
    data: {
      provider: 'ANTHROPIC',
      modelId: 'claude-opus-4-7',
      hasApiKey: true,
      updatedAt: '2026-05-04T00:00:00.000Z',
    },
    isLoading: false,
    isError: false,
  });
  mocks.useAssistModels.mockReturnValue({
    data: [
      {
        id: 'claude-opus-4-7',
        label: 'Claude Opus 4.7',
        inputPricePerMTok: '5.000000',
        outputPricePerMTok: '25.000000',
      },
      {
        id: 'claude-sonnet-4-6',
        label: 'Claude Sonnet 4.6',
        inputPricePerMTok: '3.000000',
        outputPricePerMTok: '15.000000',
      },
    ],
    isLoading: false,
  });
  mocks.useUpdatePlatformAssistConfig.mockReturnValue({
    mutateAsync: vi.fn().mockResolvedValue(undefined),
    isPending: false,
  });
});

describe('AssistConfigPage', () => {
  it('renders masked key with rotate button when key is set', () => {
    render(wrap(<AssistConfigPage />));
    expect(screen.getByDisplayValue('••••••••••')).toBeInTheDocument();
    expect(screen.getByText('Rotate key')).toBeInTheDocument();
  });

  it('save button stays disabled until form is dirty', async () => {
    render(wrap(<AssistConfigPage />));
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    await userEvent.selectOptions(screen.getByTestId('model-select'), 'claude-sonnet-4-6');
    expect(save).toBeEnabled();
  });

  it('clicking Rotate exposes a password field for the new key', async () => {
    render(wrap(<AssistConfigPage />));
    await userEvent.click(screen.getByText('Rotate key'));
    expect(screen.getByTestId('apikey-input')).toBeInTheDocument();
  });

  it('does not send apiKey field when blank', async () => {
    const mutate = vi.fn().mockResolvedValue(undefined);
    mocks.useUpdatePlatformAssistConfig.mockReturnValue({ mutateAsync: mutate, isPending: false });
    render(wrap(<AssistConfigPage />));
    await userEvent.selectOptions(screen.getByTestId('model-select'), 'claude-sonnet-4-6');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith({
        provider: 'ANTHROPIC',
        modelId: 'claude-sonnet-4-6',
        apiKey: undefined,
      }),
    );
  });
});
