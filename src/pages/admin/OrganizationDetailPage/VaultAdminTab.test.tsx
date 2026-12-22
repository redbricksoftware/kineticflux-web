import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OrgVaultStatusENUM, PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { setMockVault, resetMockVaults, defaultVaultView } from '@/mocks/fixtures/vault';
import { useAuthStore } from '@/auth/authStore';
import { VaultAdminTab } from './VaultAdminTab';

beforeEach(() => {
  resetMockVaults();
  useAuthStore.setState({
    isAuthenticated: true,
    userPermissions: [{ organizationId: null, permissions: [PermissionENUM.PLATFORM_ADMIN, PermissionENUM.MANAGE_ORG_VAULT] }],
  });
});

describe('VaultAdminTab', () => {
  it('renders the card for the URL :orgId param', async () => {
    setMockVault('org-Z', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'cached' });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/admin/organizations/org-Z/vault']}>
          <Routes>
            <Route path="/admin/organizations/:orgId/vault" element={<VaultAdminTab />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/page\.title|vault isolation/i)).toBeInTheDocument();
    // D36: the emergency lock says what it does to runs in progress.
    const emergency = screen.getByRole('heading', { name: 'Emergency Lock' }).parentElement!;
    expect(emergency).toHaveTextContent(/runs in progress can finish if auto-unseal is on/i);
  });

  it('disables Initialize when org is UNINITIALIZED (admin should not initialize on org behalf)', async () => {
    setMockVault('org-Z', defaultVaultView());
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/admin/organizations/org-Z/vault']}>
          <Routes>
            <Route path="/admin/organizations/:orgId/vault" element={<VaultAdminTab />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const init = await screen.findByRole('button', { name: /card\.cta\.initialize|^initialize$/i });
    expect(init).toBeDisabled();
  });
});
