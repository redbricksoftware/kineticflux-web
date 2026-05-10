import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OrgVaultStatusENUM, PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { setMockVault, resetMockVaults, defaultVaultView } from '@/mocks/fixtures/vault';
import { server } from '@/mocks/server';
import { useAuthStore } from '@/auth/authStore';
import { VaultLockBanner } from '../VaultLockBanner';

function renderBanner() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter><VaultLockBanner /></MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => resetMockVaults());

describe('VaultLockBanner', () => {
  it('renders nothing when no orgs are locked', async () => {
    useAuthStore.setState({
      isAuthenticated: true,
      userPermissions: [{ organizationId: 'org-A', permissions: [PermissionENUM.MANAGE_ORG_VAULT] }],
    } as Partial<ReturnType<typeof useAuthStore.getState>> as never);
    setMockVault('org-A', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'cached' });
    const { container } = renderBanner();
    // wait one tick
    await new Promise((r) => setTimeout(r, 0));
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it('renders single-org banner when one is locked', async () => {
    useAuthStore.setState({
      isAuthenticated: true,
      userPermissions: [{ organizationId: 'org-A', permissions: [PermissionENUM.MANAGE_ORG_VAULT] }],
    } as Partial<ReturnType<typeof useAuthStore.getState>> as never);
    setMockVault('org-A', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'locked' });
    server.use(http.get('/organizations/org-A', () => HttpResponse.json({
      organizationId: 'org-A', name: 'Acme Inc', slug: 'acme', isActive: true, memberCount: 1, createdAt: '2026-01-01',
    })));
    renderBanner();
    // i18n returns keys in tests; Trans with singleOrg key renders as the key text.
    expect(await screen.findByText(/globalBanner\.singleOrg/i)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /globalBanner\.cta|verify token/i })).toBeInTheDocument();
  });
});
