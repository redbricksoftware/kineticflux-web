import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { useAuthStore } from '@/auth/authStore';
import { SettingsLayout } from './SettingsLayout';

function renderLayout(orgId: string, permissions: PermissionENUM[] = []) {
  useAuthStore.setState({
    isAuthenticated: true,
    userPermissions: orgId
      ? [{ organizationId: orgId, permissions }]
      : [],
  });

  render(
    <MemoryRouter initialEntries={[`/organizations/${orgId}/settings`]}>
      <Routes>
        <Route path="/organizations/:orgId/settings" element={<SettingsLayout />} />
      </Routes>
    </MemoryRouter>,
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
      <MemoryRouter initialEntries={['/settings/profile']}>
        <Routes>
          <Route path="/settings" element={<SettingsLayout />}>
            <Route path="profile" element={null} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'Connected apps' })).toHaveAttribute('href', '/settings/connected-apps');
  });
});
