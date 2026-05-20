import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OrgVaultStatusENUM, PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { setMockVault, resetMockVaults, defaultVaultView } from '@/mocks/fixtures/vault';
import { useAuthStore } from '@/auth/authStore';
import { VaultSettingsCard } from './VaultSettingsCard';

function renderCard(orgId: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <VaultSettingsCard orgId={orgId} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  resetMockVaults();
  useAuthStore.setState({
    isAuthenticated: true,
    userPermissions: [{ organizationId: 'org-A', permissions: [PermissionENUM.MANAGE_ORG_VAULT] }],
  } as Partial<ReturnType<typeof useAuthStore.getState>> as never);
});

describe('VaultSettingsCard', () => {
  it('shows Initialize CTA when UNINITIALIZED', async () => {
    setMockVault('org-A', defaultVaultView());
    renderCard('org-A');
    expect(await screen.findByRole('button', { name: /card\.cta\.initialize|^initialize$/i })).toBeInTheDocument();
  });

  it('shows Verify CTA when ACTIVE+locked', async () => {
    setMockVault('org-A', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'locked' });
    renderCard('org-A');
    expect(await screen.findByRole('button', { name: /card\.cta\.verify|verify token/i })).toBeInTheDocument();
  });

  it('shows Migrate CTA when migrationPending', async () => {
    setMockVault('org-A', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'cached', migrationPending: true, migrationPendingCount: 4 });
    renderCard('org-A');
    expect(await screen.findByRole('button', { name: /card\.cta\.migrate|^migrate$/i })).toBeInTheDocument();
  });

  it('shows Resume rotation CTA when pendingKekVersion is set', async () => {
    setMockVault('org-A', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'cached', pendingKekVersion: 2 });
    renderCard('org-A');
    expect(await screen.findByRole('button', { name: /card\.cta\.resume|resume rotation/i })).toBeInTheDocument();
  });

  it('shows STRANDED banner and hides every mutating CTA when status is STRANDED (bug #38)', async () => {
    setMockVault('org-A', { ...defaultVaultView(), status: OrgVaultStatusENUM.STRANDED, kekVersion: 3, cacheState: 'locked' });
    renderCard('org-A');
    expect(await screen.findByText(/card\.banner\.stranded|vault state inconsistent/i)).toBeInTheDocument();
    // The status pill rendered STRANDED — guards against silent fallback to ACTIVE.
    expect(screen.getAllByText(/status\.stranded|^stranded$/i).length).toBeGreaterThan(0);
    // No mutating CTAs render on a stranded vault — operator runbook is the only path forward.
    expect(screen.queryByRole('button', { name: /card\.cta\.initialize|^initialize$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /card\.cta\.verify|verify token/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /card\.cta\.rotate|^rotate$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /card\.cta\.lock|lock now/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /card\.cta\.migrate|^migrate$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /card\.cta\.resume|resume rotation/i })).not.toBeInTheDocument();
    // Lost-token disclosure is also gone (recover would 404 against a missing Transit key).
    expect(screen.queryByText(/card\.disclosure\.lostToken/i)).not.toBeInTheDocument();
  });

  it('hides CTAs for VIEW_ORG_VAULT_STATUS only', async () => {
    useAuthStore.setState({
      isAuthenticated: true,
      userPermissions: [{ organizationId: 'org-A', permissions: [PermissionENUM.VIEW_ORG_VAULT_STATUS] }],
    } as Partial<ReturnType<typeof useAuthStore.getState>> as never);
    setMockVault('org-A', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'locked' });
    renderCard('org-A');
    // Banner key OR English copy should appear
    expect(await screen.findByText(/card\.banner\.locked|vault is locked/i)).toBeInTheDocument();
    // No CTAs
    expect(screen.queryByRole('button', { name: /card\.cta\.verify|verify token/i })).not.toBeInTheDocument();
  });
});
