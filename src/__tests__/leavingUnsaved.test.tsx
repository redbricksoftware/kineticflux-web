import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';
import { useAuthStore } from '@/auth/authStore';
import { usePendingConsents } from '@/api/consent/usePendingConsents';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { DataMapperModal } from '@/pages/FlowsCanvasPage/data-mapper/DataMapperModal';
import { useUnloadGuard } from '@/pages/admin/TemplateEditor/hooks/useUnloadGuard';
import { OneTimeSecretsDisplay } from '@/pages/settings/VaultSettingsPage/components/OneTimeSecretsDisplay';
import { AppWideConsentGate } from '@/components/shell/AppWideConsentGate';
import { UserMenu } from '@/components/shell/UserMenu';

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

function show(Page: () => React.ReactNode, extra: React.ReactNode = <UserMenu />) {
  const router = createMemoryRouter([{ path: '/', element: <><Page />{extra}</> }]);
  return render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router} /></QueryClientProvider>);
}
async function signOut() {
  // The modal of the data mapper hides the rest from the accessibility tree.
  fireEvent.click(screen.getByRole('button', { name: /user menu/i, hidden: true }));
  fireEvent.click(await screen.findByRole('menuitem', { name: /log out/i, hidden: true }));
}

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
