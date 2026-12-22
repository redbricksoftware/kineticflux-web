import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { useAuthStore } from '@/auth/authStore';
import { ACME_ORG_ID } from '@/mocks/fixtures/organizations';
import { AssistCard } from '../AssistCard';

function renderCard() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <AssistCard orgId={ACME_ORG_ID} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function mockAssistConfig(body: Record<string, unknown>) {
  server.use(
    http.get(`/organizations/${ACME_ORG_ID}/assist-config`, () => HttpResponse.json(body)),
  );
}

async function loginPlatformAdmin() {
  await useAuthStore
    .getState()
    .login({ emailOrUserName: 'platform@redbrick.com', password: 'password' });
}

describe('AssistCard', () => {
  beforeEach(() => {
    useAuthStore.getState().reset();
    localStorage.clear();
  });

  it('shows the platform-key badge and the manage deep link (default mode)', async () => {
    await loginPlatformAdmin();
    renderCard();

    expect(await screen.findByText('Platform key')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Manage Assist settings' });
    expect(link).toHaveAttribute('href', `/organizations/${ACME_ORG_ID}/settings/assist`);
  });

  it('shows provider, model, and key state for ORG_KEY orgs', async () => {
    mockAssistConfig({
      mode: 'ORG_KEY',
      provider: 'ANTHROPIC',
      modelId: 'claude-sonnet-5-6',
      hasApiKey: true,
      updatedAt: '2026-07-01T00:00:00Z',
    });
    await loginPlatformAdmin();
    renderCard();

    expect(await screen.findByText('Org key')).toBeInTheDocument();
    expect(screen.getByText('Anthropic')).toBeInTheDocument();
    expect(screen.getByText('claude-sonnet-5-6')).toBeInTheDocument();
    expect(screen.getByText('Set')).toBeInTheDocument();
  });

  it('shows the disabled badge without org-key detail rows', async () => {
    mockAssistConfig({ mode: 'DISABLED', provider: null, modelId: null, hasApiKey: false, updatedAt: null });
    await loginPlatformAdmin();
    renderCard();

    expect(await screen.findByText('Disabled')).toBeInTheDocument();
    expect(screen.queryByText('Provider')).not.toBeInTheDocument();
  });

  it('renders nothing without platform-level ASSIST_PLATFORM_CONFIGURE', async () => {
    // Org-scoped OWNER of Acme — no platform-level grants in the mock fixtures.
    await useAuthStore
      .getState()
      .login({ emailOrUserName: 'bryce@acme.com', password: 'password' });
    const { container } = renderCard();

    expect(container).toBeEmptyDOMElement();
  });

  it('degrades to a muted error line when the config fails to load', async () => {
    server.use(
      http.get(`/organizations/${ACME_ORG_ID}/assist-config`, () =>
        HttpResponse.json({ message: 'boom' }, { status: 500 }),
      ),
    );
    await loginPlatformAdmin();
    renderCard();

    expect(await screen.findByText('Could not load Assist configuration.')).toBeInTheDocument();
  });
});
