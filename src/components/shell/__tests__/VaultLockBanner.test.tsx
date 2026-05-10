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

  it('renders multi-org count + dropdown for 2+ locked orgs and opens modal on pick', async () => {
    const userEvent = (await import('@testing-library/user-event')).default;
    useAuthStore.setState({
      isAuthenticated: true,
      userPermissions: [
        { organizationId: 'org-A', permissions: [PermissionENUM.MANAGE_ORG_VAULT] },
        { organizationId: 'org-B', permissions: [PermissionENUM.MANAGE_ORG_VAULT] },
      ],
    } as Partial<ReturnType<typeof useAuthStore.getState>> as never);
    setMockVault('org-A', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'locked' });
    setMockVault('org-B', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'locked' });
    server.use(http.get('/organizations/:orgId', ({ params }) => HttpResponse.json({
      organizationId: params.orgId, name: `Org ${params.orgId}`, slug: '', isActive: true, memberCount: 1, createdAt: '2026-01-01',
    })));
    renderBanner();

    // multi-org copy keyed
    expect(await screen.findByText(/globalBanner\.multiOrg|2 organizations/i)).toBeInTheDocument();

    // open the dropdown
    const cta = screen.getByRole('button', { name: /globalBanner\.cta|verify token/i });
    await userEvent.click(cta);

    // dropdown lists each locked org by name; pick org-A
    const pickA = await screen.findByRole('button', { name: /Org org-A/i });
    await userEvent.click(pickA);

    // After picking, VerifyTokenModal opens — assert its title is rendered.
    // VerifyTokenModal renders `<DialogTitle>{t('wizard.verify.title')}</DialogTitle>`.
    expect(await screen.findByText(/wizard\.verify\.title|verify org vault token/i)).toBeInTheDocument();
  });
});
