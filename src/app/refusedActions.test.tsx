import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider, useMutation } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { http, HttpResponse } from 'msw';
import { OrgVaultStatusENUM, PermissionENUM, RoleENUM } from '@kineticflux/shared-dto/enums/index';
import { client } from '@/api/client';
import { packagePagesQueryClient, queryClient } from '@/api/queryClient';
import { useAuthStore } from '@/auth/authStore';
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';
import { defaultVaultView, resetMockVaults, setMockVault } from '@/mocks/fixtures/vault';
import { server } from '@/mocks/server';
import { LockToggle } from '@/pages/FlowsCanvasPage/LockToggle';
import { VaultAdminTab } from '@/pages/admin/OrganizationDetailPage/VaultAdminTab';
import { PlatformRoleSection } from '@/pages/admin/UserDetailPage/PlatformRoleSection';
import { ResumeRotationWizard } from '@/pages/settings/VaultSettingsPage/wizards/ResumeRotationWizard';
import { useAlertStore } from '@/stores/alertStore';

/** With the app's own query client, so that its global alert takes part. */
const inApp = (ui: ReactNode, path = '/', route = '/') =>
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes><Route path={route} element={ui} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
const refuse = () => HttpResponse.json({ message: 'svc says why' }, { status: 409 });
const click = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));

/** Waits a moment longer than the first alert, for a second one to arrive. */
async function onlyAlert() {
  await waitFor(() => expect(useAlertStore.getState().alerts).not.toHaveLength(0));
  await new Promise((r) => setTimeout(r, 50));
  expect(useAlertStore.getState().alerts).toHaveLength(1);
  return useAlertStore.getState().alerts[0]!;
}

describe('a refused action says once why', () => {
  beforeEach(() => {
    queryClient.clear();
    resetMockVaults();
    useAlertStore.setState({ alerts: [] });
    useAuthStore.setState({
      isAuthenticated: true,
      userPermissions: [{ organizationId: null, permissions: [PermissionENUM.SUPER_ADMIN_SUPER_ADMIN] }],
    });
  });

  it('when the language cannot be saved', async () => {
    server.use(http.patch('/auth/update-profile', refuse));
    inApp(<LanguageSwitcher />);
    await userEvent.selectOptions(screen.getByRole('combobox'), 'en');
    expect(await onlyAlert()).toMatchObject({ variant: 'error', title: 'svc says why' });
  });

  it('when a vault cannot be locked', async () => {
    server.use(http.post('/admin/organizations/org-Z/vault/lock', refuse));
    setMockVault('org-Z', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'cached' });
    inApp(<VaultAdminTab />, '/v/org-Z', '/v/:orgId');
    const emergency = within(screen.getByRole('heading', { name: 'Emergency Lock' }).parentElement!);
    await userEvent.click(emergency.getByRole('button'));
    await userEvent.click(emergency.getAllByRole('button')[0]!);
    expect(await onlyAlert()).toMatchObject({ variant: 'error', title: 'svc says why' });
  });

  it('when a platform role cannot be revoked', async () => {
    server.use(http.delete('/admin/users/u-1/platform-role/m-1', refuse));
    inApp(<PlatformRoleSection userId="u-1" memberships={[{ roleMembershipId: 'm-1', roleENUM: RoleENUM.PLATFORM_ADMIN, organizationId: null, isActive: true, createdAt: '2026-04-01T00:00:00Z' }]} />);
    await click(/revoke/i);
    await click(/^revoke$/i);
    expect(await onlyAlert()).toMatchObject({ variant: 'error', title: 'svc says why' });
  });

  it('under what the component calls it, when it has words of its own', async () => {
    server.use(http.post('/organizations/o-1/flows/f-1/lock', refuse));
    inApp(<LockToggle orgId="o-1" flowId="f-1" isLocked={false} lockedByUserId={null} lockedAt={null} currentUserId="u-1" canEdit canForceUnlock={false} />);
    await userEvent.click(screen.getByTestId('lock-toggle'));
    expect(await onlyAlert()).toMatchObject({ variant: 'error', title: expect.stringMatching(/lock/i), description: 'svc says why' });
  });

  it('not in an alert, but in the wizard, when a key rotation cannot be resumed for another reason than the token', async () => {
    server.use(http.post('/organizations/org-A/vault/resume-rotation', refuse));
    inApp(<ResumeRotationWizard open orgId="org-A" threshold={0} onClose={() => {}} />);
    await userEvent.type(screen.getByLabelText(/current organization vault token/i), 'a'.repeat(40));
    await userEvent.type(screen.getByLabelText(/new organization vault token/i), 'b'.repeat(40));
    await click(/continue/i);
    await click(/^resume$/i);
    expect(await screen.findByText('svc says why')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 50));
    expect(useAlertStore.getState().alerts).toEqual([]);
  });

  it('not at all in an alert on the page of a package, whose form shows it', async () => {
    let refused = false;
    server.use(http.post('/refused', () => ((refused = true), refuse())));
    function PackageForm() {
      const save = useMutation({ mutationFn: () => client.post('/refused') });
      return <button onClick={() => save.mutate()}>{save.isError ? 'Refused' : 'Save'}</button>;
    }
    render(<QueryClientProvider client={packagePagesQueryClient}><PackageForm /></QueryClientProvider>);
    await click('Save');
    await screen.findByRole('button', { name: 'Refused' });
    expect(refused).toBe(true);
    expect(useAlertStore.getState().alerts).toEqual([]);
    // Still one cache: what is cleared or invalidated in one is so in the other.
    expect(packagePagesQueryClient.getQueryCache()).toBe(queryClient.getQueryCache());
  });
});
