import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { useAuthStore } from '@/auth/authStore';
import { ACME_ORG_ID } from '@/mocks/fixtures/organizations';
import { SettingsTab } from '../SettingsTab';

function renderTab() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <SettingsTab orgId={ACME_ORG_ID} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('SettingsTab — failure notifications', () => {
  beforeEach(() => {
    useAuthStore.getState().reset();
    localStorage.clear();
  });

  it('renders existing flowFailureContacts as chips', async () => {
    // Override org GET to include flowFailureContacts
    server.use(
      http.get(`/organizations/${ACME_ORG_ID}`, () =>
        HttpResponse.json({
          organizationId: ACME_ORG_ID,
          name: 'Acme Corp',
          slug: 'acme-corp',
          isActive: true,
          memberCount: 3,
          createdAt: '2026-04-01T00:00:00Z',
          updatedAt: '2026-04-01T00:00:00Z',
          flowFailureContacts: ['existing@acme.com'],
        }),
      ),
    );

    // Log in as platform admin so org details are accessible
    await useAuthStore
      .getState()
      .login({ emailOrUserName: 'platform@redbrick.com', password: 'password' });

    renderTab();

    await waitFor(() => {
      expect(screen.getByText('existing@acme.com')).toBeInTheDocument();
    });
  });

  it('adds an email and saves the updated list', async () => {
    let patchBody: unknown = null;

    server.use(
      http.get(`/organizations/${ACME_ORG_ID}`, () =>
        HttpResponse.json({
          organizationId: ACME_ORG_ID,
          name: 'Acme Corp',
          slug: 'acme-corp',
          isActive: true,
          memberCount: 3,
          createdAt: '2026-04-01T00:00:00Z',
          updatedAt: '2026-04-01T00:00:00Z',
          flowFailureContacts: ['existing@acme.com'],
        }),
      ),
      http.patch(`/organizations/${ACME_ORG_ID}`, async ({ request }) => {
        patchBody = await request.json();
        return HttpResponse.json({
          organizationId: ACME_ORG_ID,
          name: 'Acme Corp',
          slug: 'acme-corp',
          isActive: true,
          memberCount: 3,
          createdAt: '2026-04-01T00:00:00Z',
          updatedAt: '2026-04-01T00:00:00Z',
          flowFailureContacts: ['existing@acme.com', 'new@acme.com'],
        });
      }),
    );

    await useAuthStore
      .getState()
      .login({ emailOrUserName: 'platform@redbrick.com', password: 'password' });

    renderTab();

    // Wait for the org data to load and the chip input to appear
    const input = await screen.findByPlaceholderText(/add email/i);
    await userEvent.type(input, 'new@acme.com{Enter}');
    await userEvent.click(screen.getByRole('button', { name: /save notification recipients/i }));

    await waitFor(() => {
      expect(patchBody).toMatchObject({
        flowFailureContacts: ['existing@acme.com', 'new@acme.com'],
      });
    });
  });
});

describe('SettingsTab — Assist card', () => {
  beforeEach(() => {
    useAuthStore.getState().reset();
    localStorage.clear();
  });

  it('shows the Assist card for platform admins', async () => {
    await useAuthStore
      .getState()
      .login({ emailOrUserName: 'platform@redbrick.com', password: 'password' });
    renderTab();

    expect(await screen.findByTestId('assist-card')).toBeInTheDocument();
  });
});
