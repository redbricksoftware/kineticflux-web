import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { AssistOrgConfigPage } from './AssistOrgConfigPage';

vi.mock('@/api/assistConfig', () => ({
  useOrgAssistConfig: vi.fn(),
  useUpdateOrgAssistConfig: vi.fn(),
  useAssistModels: vi.fn().mockReturnValue({ data: [] }),
}));

vi.mock('@/auth/authStore', () => ({
  useAuthStore: vi.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = vi.mocked(await import('@/api/assistConfig')) as any;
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
  api.useOrgAssistConfig.mockReturnValue({
    data: {
      mode: 'ORG_KEY',
      provider: 'ANTHROPIC',
      modelId: 'claude-opus-4-7',
      hasApiKey: true,
      updatedAt: null,
    },
    isLoading: false,
  });
  api.useUpdateOrgAssistConfig.mockReturnValue({
    mutateAsync: vi.fn().mockResolvedValue(undefined),
  });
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
    api.useUpdateOrgAssistConfig.mockReturnValue({ mutateAsync: mutate });
    render(wrap());
    await userEvent.click(screen.getByTestId('mode-card-DISABLED'));
    expect(screen.getByRole('dialog', { name: /confirm assist mode change/i })).toBeInTheDocument();
    expect(mutate).not.toHaveBeenCalled();
    await userEvent.click(screen.getByTestId('confirm-mode-change'));
    await waitFor(() => expect(mutate).toHaveBeenCalledWith({ mode: 'DISABLED' }));
  });

  it('hides org key form when mode is not ORG_KEY', () => {
    api.useOrgAssistConfig.mockReturnValue({
      data: { mode: 'PLATFORM_KEY', provider: null, modelId: null, hasApiKey: false, updatedAt: null },
      isLoading: false,
    });
    render(wrap());
    expect(screen.queryByText('Organization API Key')).not.toBeInTheDocument();
  });
});
