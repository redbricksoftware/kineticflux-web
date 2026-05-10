import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OrgVaultStatusENUM, PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { setMockVault, resetMockVaults, defaultVaultView } from '@/mocks/fixtures/vault';
import { useAuthStore } from '@/auth/authStore';
import { VaultSettingsPage } from './VaultSettingsPage';

beforeEach(() => {
  resetMockVaults();
  useAuthStore.setState({
    isAuthenticated: true,
    userPermissions: [{ organizationId: 'org-A', permissions: [PermissionENUM.MANAGE_ORG_VAULT] }],
  } as Partial<ReturnType<typeof useAuthStore.getState>> as never);
});

describe('VaultSettingsPage', () => {
  it('renders the card for the URL :orgId param', async () => {
    setMockVault('org-A', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'cached' });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/organizations/org-A/settings/vault']}>
          <Routes>
            <Route path="/organizations/:orgId/settings/vault" element={<VaultSettingsPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/page\.title|vault isolation/i)).toBeInTheDocument();
  });
});
