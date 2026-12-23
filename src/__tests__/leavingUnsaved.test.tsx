import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';
import { server } from '@/mocks/server';
import { useAuthStore } from '@/auth/authStore';
import { usePendingConsents } from '@/api/consent/usePendingConsents';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { DataMapperModal } from '@/pages/FlowsCanvasPage/data-mapper/DataMapperModal';
import { useUnloadGuard } from '@/pages/admin/TemplateEditor/hooks/useUnloadGuard';
import { OneTimeSecretsDisplay } from '@/pages/settings/VaultSettingsPage/components/OneTimeSecretsDisplay';
import { AppWideConsentGate } from '@/components/shell/AppWideConsentGate';
import { ImpersonationBanner } from '@/components/shell/ImpersonationBanner';
import { MemberOrgSwitcherModal } from '@/components/shell/MemberOrgSwitcherModal';
import { UserMenu } from '@/components/shell/UserMenu';
import { useActiveOrgStore } from '@/stores/activeOrgStore';

vi.mock('@/api/consent/usePendingConsents', () => ({ usePendingConsents: vi.fn() }));
vi.mock('@/auth/useActiveOrgId', () => ({ useActiveOrgId: () => 'org-1' }));

const schema = { kind: 'object' as const, optional: false, fields: {} };
const mapper: DataMapperConfigDTO = {
  mode: 'manual', mappings: [], dynamicFields: [], outputMode: 'single', errorMode: 'fail', cacheMode: 'always',
  source: { kind: 'sample', data: {}, inferred: schema },
  target: { kind: 'manual', inferred: schema },
};

const UNSAVED = /unsaved changes/i;
const pages: Record<string, [page: () => React.ReactNode, asks: RegExp]> = {
  'the canvas': [function Canvas() { useUnsavedChangesGuard(true); return null; }, UNSAVED],
  'the template editor': [function Editor() { useUnloadGuard(true); return null; }, UNSAVED],
  'the data mapper': [() => <DataMapperModal open initial={mapper} onOpenChange={() => {}} onSave={() => {}} />, UNSAVED],
  'vault shares that are shown once': [
    () => <OneTimeSecretsDisplay token="T" shares={[]} threshold={0} totalShares={0} holderHints={[]} onDone={() => {}} />,
    /lost forever/i,
  ],
};

describe('another organization is chosen in the header, which takes the page away', () => {
  afterEach(() => { vi.unstubAllGlobals(); useAuthStore.setState(useAuthStore.getInitialState()); useActiveOrgStore.setState({ explicitOrgId: null }); });

  it.each(Object.entries(pages).filter(([what]) => what !== 'the data mapper'))('so it asks once, before anything changes: %s', async (_what, [Page, asks]) => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);
    server.use(http.get('*/organizations', () => HttpResponse.json([{ organizationId: 'org-2', name: 'Globex', slug: 'g' }])));
    useAuthStore.setState({ userPermissions: ['org-1', 'org-2'].map((organizationId) => ({ organizationId, permissions: [] })), isAuthenticated: true });
    const router = createMemoryRouter([{ path: '/', element: <><Page /><MemberOrgSwitcherModal open onClose={() => {}} currentOrgId="org-1" /></> }, { path: '/home' }]);
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RouterProvider router={router} /></QueryClientProvider>);
    const other = await screen.findByRole('option', { name: /Globex|org-2/ });
    fireEvent.click(other);
    expect(confirm).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(asks));
    expect(useActiveOrgStore.getState().explicitOrgId).toBeNull();
    expect(router.state.location.pathname).toBe('/');
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole('option', { name: /Globex|org-2/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/home'));
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(useActiveOrgStore.getState().explicitOrgId).toBe('org-2');
  });
});

function show(Page: () => React.ReactNode, extra: React.ReactNode = <UserMenu />) {
  const router = createMemoryRouter([{ path: '/', element: <><Page />{extra}</> }]);
  return render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router} /></QueryClientProvider>);
}
async function signOut() {
  // The modal of the data mapper hides the rest from the accessibility tree.
  fireEvent.click(screen.getByRole('button', { name: /user menu/i, hidden: true }));
  fireEvent.click(await screen.findByRole('menuitem', { name: /log out/i, hidden: true }));
}

describe('ending impersonation from the banner loads the page anew too', () => {
  const ended = vi.fn(() => new HttpResponse(null, { status: 503 })); // so that this page stays
  const session = { sessionId: 's', targetUserId: 'u', targetOrgId: 'org-1', reason: 'support', startedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 600_000).toISOString() };
  beforeEach(() => {
    ended.mockClear();
    server.use(
      http.get('*/platform/impersonate/current', () => HttpResponse.json({ session, targetUser: { userId: 'u', name: 'Ben', emailOrUserName: 'ben@x' }, targetOrg: { organizationId: 'org-1', name: 'Acme' } })),
      http.post('*/platform/impersonate/end', ended),
    );
    useAuthStore.setState({ userPermissions: [{ organizationId: null, permissions: [PermissionENUM.PLATFORM_ADMIN] }], isAuthenticated: true });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    useAuthStore.setState(useAuthStore.getInitialState());
  });

  it('so it asks first when something is not saved', async () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);
    show(pages['the canvas']![0], <ImpersonationBanner />);
    const end = await screen.findByRole('button', { name: /end/i });
    await userEvent.click(end);
    expect(confirm).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(UNSAVED));
    expect(ended).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    await userEvent.click(end);
    await waitFor(() => expect(ended).toHaveBeenCalledTimes(1));
  });
});

describe('signing out would drop what is not saved, for the page is loaded anew', () => {
  const logout = vi.fn(() => Promise.resolve());
  const confirm = vi.fn();
  beforeEach(() => {
    logout.mockClear();
    confirm.mockReset().mockReturnValue(false);
    vi.stubGlobal('confirm', confirm);
    useAuthStore.setState({ logout });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    useAuthStore.setState(useAuthStore.getInitialState());
  });

  it.each(Object.entries(pages))('so it asks first: %s', async (what, [Page, asks]) => {
    show(Page);
    if (what === 'the data mapper') fireEvent.click(screen.getByText(/Add field/));
    await signOut();
    expect(confirm).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(asks));
    expect(logout).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    await signOut();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it('and with nothing to lose it does not ask, also after the page with the changes is gone', async () => {
    show(pages['the canvas']![0]).unmount();
    show(() => null);
    await signOut();
    expect(confirm).not.toHaveBeenCalled();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it('also from the notice that stands over the page when the consents cannot be read', async () => {
    vi.mocked(usePendingConsents).mockReturnValue({ isError: true, refetch: vi.fn() } as never);
    show(pages['the canvas']![0], <AppWideConsentGate />);
    await userEvent.click(screen.getByRole('button', { name: /log out/i }));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(logout).not.toHaveBeenCalled();
  });
});
