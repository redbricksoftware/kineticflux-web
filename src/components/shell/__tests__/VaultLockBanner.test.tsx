import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OrgVaultStatusENUM, PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { mockVaultOperation, setMockVault, setMockVaultOperation, resetMockVaults, defaultVaultView } from '@/mocks/fixtures/vault';
import { server } from '@/mocks/server';
import { useAuthStore } from '@/auth/authStore';
import { VaultLockBanner } from '../VaultLockBanner';

function renderBanner(path = '/') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}><VaultLockBanner /></MemoryRouter>
    </QueryClientProvider>,
  );
  return Object.assign(qc, view);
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

  // Somebody closed the tab in the middle of it (web-911-06).
  it.each([
    ['nobody works on', null, '/', 1],
    ['svc works on', mockVaultOperation(), '/', 0],
    ['nobody works on, on the page of the vault', null, '/organizations/org-A/settings/vault', 0],
  ])('a rotation that %s', async (_name, operation, path, banners) => {
    useAuthStore.setState({
      isAuthenticated: true,
      userPermissions: [{ organizationId: 'org-A', permissions: [PermissionENUM.MANAGE_ORG_VAULT] }],
    } as Partial<ReturnType<typeof useAuthStore.getState>> as never);
    setMockVault('org-A', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'cached', pendingKekVersion: 2 });
    setMockVaultOperation('org-A', operation);
    server.use(http.get('/organizations/org-A', () => HttpResponse.json({ organizationId: 'org-A', name: 'Acme Inc' })));
    const qc = renderBanner(path);
    await waitFor(() => expect(qc.getQueryState(['vault', 'org-A', 'operation'])?.status).toBe('success'));
    if (banners) {
      expect(await screen.findByRole('alert')).toHaveTextContent('The rotation of the vault of Acme Inc did not complete.');
      expect(screen.getByRole('link', { name: 'Open vault' })).toHaveAttribute('href', '/organizations/org-A/settings/vault');
    } else {
      await waitFor(() => expect(qc.isFetching()).toBe(0));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    }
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
    // Trans renders real English; assert the org name appears and the CTA button.
    expect(await screen.findByText('Acme Inc')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /verify token/i })).toBeInTheDocument();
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

    // multi-org: Trans renders real English with count
    expect(await screen.findByText(/2 organizations/i)).toBeInTheDocument();

    // open the dropdown
    const cta = screen.getByRole('button', { name: /verify token/i });
    await userEvent.click(cta);

    // dropdown lists each locked org by name; pick org-A
    const pickA = await screen.findByRole('button', { name: /Org org-A/i });
    await userEvent.click(pickA);

    // After picking, VerifyTokenModal opens — assert its title is rendered.
    // VerifyTokenModal renders `<DialogTitle>{t('wizard.verify.title')}</DialogTitle>`.
    expect(await screen.findByText(/wizard\.verify\.title|verify org vault token/i)).toBeInTheDocument();
  });
});
