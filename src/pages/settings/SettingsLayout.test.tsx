import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { useAuthStore } from '@/auth/authStore';
import { SettingsLayout } from './SettingsLayout';

function withQueryClient(node: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{node}</QueryClientProvider>;
}

function renderLayout(orgId: string, permissions: PermissionENUM[] = []) {
  useAuthStore.setState({
    isAuthenticated: true,
    userPermissions: orgId
      ? [{ organizationId: orgId, permissions }]
      : [],
  });

  render(
    withQueryClient(
      <MemoryRouter initialEntries={[`/organizations/${orgId}/settings`]}>
        <Routes>
          <Route path="/organizations/:orgId/settings" element={<SettingsLayout />} />
        </Routes>
      </MemoryRouter>,
    ),
  );
}

beforeEach(() => {
  useAuthStore.setState({
    isAuthenticated: false,
    userPermissions: [],
  });
});

describe('SettingsLayout nav', () => {
  it('shows the Vault link when user has MANAGE_ORG_VAULT', () => {
    renderLayout('org-A', [PermissionENUM.MANAGE_ORG_VAULT]);
    expect(screen.getByRole('link', { name: /vault|nav\.label/i })).toBeInTheDocument();
  });

  it('shows the Vault link when user has VIEW_ORG_VAULT_STATUS', () => {
    renderLayout('org-A', [PermissionENUM.VIEW_ORG_VAULT_STATUS]);
    expect(screen.getByRole('link', { name: /vault|nav\.label/i })).toBeInTheDocument();
  });

  it('hides the Vault link when user lacks vault permissions', () => {
    renderLayout('org-A', [PermissionENUM.ORGANIZATION_READ]);
    expect(screen.queryByRole('link', { name: /vault|nav\.label/i })).not.toBeInTheDocument();
  });

  it('shows Usage link when user has ORGANIZATION_READ', () => {
    renderLayout('org-A', [PermissionENUM.ORGANIZATION_READ]);
    expect(screen.getByRole('link', { name: /usage/i })).toBeInTheDocument();
  });

  it('shows Assist link when user has ASSIST_ORG_CONFIGURE', () => {
    renderLayout('org-A', [PermissionENUM.ASSIST_ORG_CONFIGURE]);
    expect(screen.getByRole('link', { name: /assist/i })).toBeInTheDocument();
  });

  it('shows Connectors link when user has CONNECTOR_MANAGE', () => {
    renderLayout('org-A', [PermissionENUM.CONNECTOR_MANAGE]);
    expect(screen.getByRole('link', { name: /connectors/i })).toBeInTheDocument();
  });

  it('shows Tier Policy link when user has PROVIDER_ALLOWLIST_MANAGE', () => {
    renderLayout('org-A', [PermissionENUM.PROVIDER_ALLOWLIST_MANAGE]);
    expect(screen.getByRole('link', { name: /tier policy/i })).toBeInTheDocument();
  });

  it('hides Tier Policy link when user lacks PROVIDER_ALLOWLIST_MANAGE', () => {
    renderLayout('org-A', [PermissionENUM.ORGANIZATION_READ]);
    expect(screen.queryByRole('link', { name: /tier policy/i })).not.toBeInTheDocument();
  });

  it.each([
    [[PermissionENUM.MEMBERSHIP_MANAGE], 1],
    [[PermissionENUM.ORGANIZATION_READ], 0],
  ])('shows the connected apps of an organization to who manages its members: %s', (permissions, links) => {
    renderLayout('org-A', permissions);
    expect(screen.queryAllByRole('link', { name: 'Connected apps' })).toHaveLength(links);
  });

  it('shows everyone their own connected apps', () => {
    render(
      withQueryClient(
        <MemoryRouter initialEntries={['/settings/profile']}>
          <Routes>
            <Route path="/settings" element={<SettingsLayout />}>
              <Route path="profile" element={null} />
            </Route>
          </Routes>
        </MemoryRouter>,
      ),
    );
    expect(screen.getByRole('link', { name: 'Profile' })).toHaveAttribute('href', '/settings/profile');
    expect(screen.getByRole('link', { name: 'Connected apps' })).toHaveAttribute('href', '/settings/connected-apps');
  });

  it.each(['/settings/profile', '/settings/connected-apps', '/secrets'])(
    'uses absolute links and shows Secrets from %s',
    (entry) => {
      useAuthStore.setState({
        isAuthenticated: true,
        userPermissions: [{ organizationId: 'org-A', permissions: [PermissionENUM.SECRET_MANAGE] }],
      });

      render(
        withQueryClient(
          <MemoryRouter initialEntries={[entry]}>
            <Routes>
              <Route element={<SettingsLayout />}>
                <Route path="/secrets" element={null} />
              </Route>
              <Route path="/settings" element={<SettingsLayout />}>
                <Route path="profile" element={null} />
                <Route path="connected-apps" element={null} />
              </Route>
            </Routes>
          </MemoryRouter>,
        ),
      );

      expect(screen.getByRole('link', { name: 'Profile' })).toHaveAttribute('href', '/settings/profile');
      expect(screen.getByRole('link', { name: 'Connected apps' })).toHaveAttribute('href', '/settings/connected-apps');
      expect(screen.getByRole('link', { name: 'Secrets' })).toHaveAttribute('href', '/secrets');
    },
  );

  it.each([
    'assist',
    'my-assist',
    'usage',
    'connectors',
    'agents',
    'mcp-servers',
    'connected-apps',
    'vault',
    'tier-policy',
    'billing',
  ])('uses absolute hrefs for every org settings tab from /organizations/org-A/settings/%s', (subpath) => {
    useAuthStore.setState({
      isAuthenticated: true,
      userPermissions: [{
        organizationId: 'org-A',
        permissions: [
          PermissionENUM.SECRET_MANAGE,
          PermissionENUM.ASSIST_ORG_CONFIGURE,
          PermissionENUM.FLOW_EDIT,
          PermissionENUM.ORGANIZATION_READ,
          PermissionENUM.CONNECTOR_MANAGE,
          PermissionENUM.AGENT_READ,
          PermissionENUM.MCP_SERVER_READ,
          PermissionENUM.MEMBERSHIP_MANAGE,
          PermissionENUM.MANAGE_ORG_VAULT,
          PermissionENUM.PROVIDER_ALLOWLIST_MANAGE,
          PermissionENUM.BILLING_MANAGE,
        ],
      }],
    });

    render(
      withQueryClient(
        <MemoryRouter initialEntries={[`/organizations/org-A/settings/${subpath}`]}>
          <Routes>
            <Route path="/organizations/:orgId/settings" element={<SettingsLayout />}>
              <Route path=":tab" element={null} />
            </Route>
          </Routes>
        </MemoryRouter>,
      ),
    );

    expect(screen.getByRole('link', { name: 'Secrets' })).toHaveAttribute('href', '/secrets');
    expect(screen.getByRole('link', { name: 'Assist' })).toHaveAttribute('href', '/organizations/org-A/settings/assist');
    expect(screen.getByRole('link', { name: 'My Assist Key' })).toHaveAttribute('href', '/organizations/org-A/settings/my-assist');
    expect(screen.getByRole('link', { name: 'Token usage' })).toHaveAttribute('href', '/organizations/org-A/settings/usage');
    expect(screen.getByRole('link', { name: 'Connectors' })).toHaveAttribute('href', '/organizations/org-A/settings/connectors');
    expect(screen.getByRole('link', { name: 'On-Prem Agents' })).toHaveAttribute('href', '/organizations/org-A/settings/agents');
    expect(screen.getByRole('link', { name: 'MCP Servers' })).toHaveAttribute('href', '/organizations/org-A/settings/mcp-servers');
    expect(screen.getByRole('link', { name: 'Connected apps' })).toHaveAttribute('href', '/organizations/org-A/settings/connected-apps');
    expect(screen.getByRole('link', { name: /vault|nav\.label/i })).toHaveAttribute('href', '/organizations/org-A/settings/vault');
    expect(screen.getByRole('link', { name: 'Tier Policy' })).toHaveAttribute('href', '/organizations/org-A/settings/tier-policy');
    expect(screen.getByRole('link', { name: 'Billing' })).toHaveAttribute('href', '/organizations/org-A/settings/billing');
  });

  it('wraps navigation tabs instead of forcing horizontal scroll', () => {
    renderLayout('org-A', [PermissionENUM.ORGANIZATION_READ, PermissionENUM.BILLING_MANAGE]);
    const nav = screen.getByRole('navigation');
    const list = nav.querySelector('ul');
    expect(nav.className).not.toContain('overflow-x-auto');
    expect(list?.className).toContain('flex-wrap');
    expect(list?.className).not.toContain('min-w-max');
  });
});
