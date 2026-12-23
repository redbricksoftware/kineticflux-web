import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OrgVaultStatusENUM, PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { mockVaultOperation, setMockVault, setMockVaultOperation, resetMockVaults, defaultVaultView } from '@/mocks/fixtures/vault';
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
  });
});

describe('VaultSettingsCard', () => {
  it('says that the status could not be loaded, and can ask again (web-060-10)', async () => {
    let answers = 0;
    server.use(http.get('/organizations/:orgId/vault/status', () =>
      ++answers === 1 ? HttpResponse.json({ message: 'You may not see the vault.' }, { status: 403 }) : HttpResponse.json(defaultVaultView())));
    renderCard('org-A');
    expect(await screen.findByRole('alert')).toHaveTextContent('The state of the vault could not be loaded.');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: /^initialize$/i })).toBeInTheDocument();
  });

  // Begun by somebody else, or before the page was loaded again (web-911-06).
  it.each([['rotation', /A rotation is running/, 'Resume rotation'], ['migration', /A migration is running/, 'Migrate']] as const)('a %s that is running is waited for, and offered again when it has stopped', async (kind, text, cta) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      setMockVault('org-A', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'cached', pendingKekVersion: kind === 'rotation' ? 2 : null, migrationPending: kind === 'migration', migrationPendingCount: 3 });
      setMockVaultOperation('org-A', mockVaultOperation({ kind }));
      renderCard('org-A');
      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: cta })).not.toBeInTheDocument();
      setMockVaultOperation('org-A', mockVaultOperation({ kind, status: 'given_up' }));
      await act(() => vi.advanceTimersByTimeAsync(3_500));
      expect(await screen.findByRole('button', { name: cta })).toBeInTheDocument();
      expect(screen.queryByText(text)).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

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

  // What a lock by the platform team leaves (web-007-01, web-060-01).
  it.each(['locked', 'cached'] as const)('a vault with status LOCKED can be opened with the token or with shares (%s here)', async (cacheState) => {
    setMockVault('org-A', { ...defaultVaultView(), status: OrgVaultStatusENUM.LOCKED, kekVersion: 1, cacheState, pendingKekVersion: 2 });
    renderCard('org-A');
    expect(await screen.findByRole('button', { name: 'Verify token' })).toBeInTheDocument();
    expect(screen.getByText('LOCKED')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/vault is locked/i);
    expect(screen.getByText('Recover with shares')).toBeInTheDocument();
    for (const name of ['Rotate', 'Lock now', 'Resume rotation', 'Initialize']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  });

  // D36: what a lock does to a run in progress.
  it('says what locking does to runs, next to Lock now', async () => {
    setMockVault('org-A', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'cached' });
    renderCard('org-A');
    expect(await screen.findByRole('button', { name: 'Lock now' })).toHaveAccessibleDescription(
      'Locking the vault stops new runs that need secrets. Runs in progress can finish if auto-unseal is on; if it is off, they fail at the next encrypted secret they need, and the steps they already completed are not undone.',
    );
  });

  it('lets a person enter a new token that nobody has entered yet (web-910-02)', async () => {
    setMockVault('org-A', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'cached', newTokenUnconfirmedSince: '2026-12-22T10:00:00.000Z' });
    renderCard('org-A');
    expect(await screen.findByRole('button', { name: 'Verify token' })).toBeInTheDocument();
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
    });
    setMockVault('org-A', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'locked' });
    renderCard('org-A');
    // Banner key OR English copy should appear
    expect(await screen.findByText(/card\.banner\.locked|vault is locked/i)).toBeInTheDocument();
    // No CTAs
    expect(screen.queryByRole('button', { name: /card\.cta\.verify|verify token/i })).not.toBeInTheDocument();
  });
});
