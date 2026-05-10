import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useAuthStore } from '@/auth/authStore';
import { SettingsLayout } from './SettingsLayout';

beforeEach(() => useAuthStore.setState({ isAuthenticated: true, userPermissions: [] } as Partial<ReturnType<typeof useAuthStore.getState>> as never));

describe('SettingsLayout', () => {
  it('shows Vault tab when user has MANAGE_ORG_VAULT', () => {
    useAuthStore.setState({
      isAuthenticated: true,
      userPermissions: [{ organizationId: 'org-A', permissions: [PermissionENUM.MANAGE_ORG_VAULT] }],
    } as Partial<ReturnType<typeof useAuthStore.getState>> as never);
    render(
      <MemoryRouter initialEntries={['/organizations/org-A/settings/vault']}>
        <Routes>
          <Route path="/organizations/:orgId/settings" element={<SettingsLayout />}>
            <Route path="vault" element={<div>vault page</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: /vault|nav\.label/i })).toBeInTheDocument();
  });

  it('hides Vault tab without any vault permission', () => {
    render(
      <MemoryRouter initialEntries={['/organizations/org-A/settings']}>
        <Routes>
          <Route path="/organizations/:orgId/settings" element={<SettingsLayout />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.queryByRole('link', { name: /vault|nav\.label/i })).not.toBeInTheDocument();
  });
});
