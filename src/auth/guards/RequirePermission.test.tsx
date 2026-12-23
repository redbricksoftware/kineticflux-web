import { useState, type ReactNode } from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { setupI18nForTests } from '@/i18n/testUtils';
import { useAuthStore, type AuthStore } from '@/auth/authStore';
import { FormDialog, Input, RefusedBanner, SaveButton } from '@/components/ui';
import { RequirePermission } from './RequirePermission';

setupI18nForTests();

// Typed partial seed of the real store (zustand setState accepts Partial<State>)
// — replaces the prior `as never` casts that hid the seed's true shape.
function seedAuth(partial: Partial<AuthStore>): void {
  useAuthStore.setState(partial);
}

function renderGuard(initialPath = '/') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialPath]}>
        <RequirePermission permissions={[PermissionENUM.FLOW_EDIT]}>
          <div data-testid="protected">secret</div>
        </RequirePermission>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const ORG_ID = '11111111-1111-1111-1111-111111111111';

describe('RequirePermission', () => {
  beforeEach(() => {
    seedAuth({
      userPermissions: [],
      isRefreshing: false,
    });
  });

  it('does not flash NotAuthorized while a refresh is in flight', () => {
    // Token claims are momentarily absent during the shared refresh; the guard
    // must render a neutral loading state, not the NotAuthorized page.
    seedAuth({ isRefreshing: true });
    renderGuard();

    expect(screen.queryByText(/not authorized/i)).toBeNull();
    expect(screen.queryByTestId('protected')).toBeNull();
    expect(screen.getByText(/loading/i)).toBeInTheDocument();
  });

  it('renders NotAuthorized once refresh settles and permission is still missing', () => {
    seedAuth({ isRefreshing: false, userPermissions: [] });
    renderGuard();
    expect(screen.getByText(/not authorized/i)).toBeInTheDocument();
  });

  // WEB-TEST-003: the guard's two existing cases only cover the DENY
  // direction. Neither exercises useActiveOrgId->hasPermission->allow-render
  // wiring, so a check-inversion regression (or a broken orgId feed) that
  // denies every authorized user would still pass CI green. Rendered on an
  // org-scoped path (/flows, one of ORG_SCOPED_PATH_PREFIXES in
  // useActiveOrgId.ts) so orgId resolution goes through the real
  // "no explicit selection -> first org membership" fallback exactly like
  // routes.tsx's <RequirePermission permissions={[PermissionENUM.FLOW_READ]}>
  // wrapping /flows, instead of trivially resolving to null on "/".
  it('renders the children once the caller holds the permission (grant/ALLOW path)', () => {
    seedAuth({
      isRefreshing: false,
      userPermissions: [{ organizationId: ORG_ID, permissions: [PermissionENUM.FLOW_EDIT] }],
    });
    renderGuard('/flows');
    expect(screen.getByTestId('protected')).toBeInTheDocument();
    expect(screen.queryByText(/not authorized/i)).toBeNull();
  });

  describe('when the permission is taken away while the page is open (web-924-05)', () => {
    const KEPT = /What is on the screen stays/;
    const OTHER_ORG = '22222222-2222-2222-2222-222222222222';
    const person = { userId: 'u-1', emailOrUserName: 'a@example.com', name: 'A', preferredTheme: 'light' as const, mustChangePassword: false };
    const may = (permissions: PermissionENUM[], organizationId = ORG_ID) => [{ organizationId, permissions }];
    const setAuth = (state: Partial<AuthStore>) => act(() => seedAuth(state));

    function show(page: ReactNode) {
      seedAuth({ user: person, isAuthenticated: true, userPermissions: may([PermissionENUM.FLOW_EDIT]) });
      render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <MemoryRouter initialEntries={['/flows']}>
            <RefusedBanner />
            <RequirePermission permissions={[PermissionENUM.FLOW_EDIT]}>{page}</RequirePermission>
          </MemoryRouter>
        </QueryClientProvider>,
      );
    }
    const form = <><Input aria-label="Name" defaultValue="" /><SaveButton>Save</SaveButton></>;

    it('keeps typed work, which cannot be saved until access is back', async () => {
      show(form);
      const field = screen.getByLabelText('Name');
      await userEvent.type(field, 'typed');
      setAuth({ userPermissions: may([PermissionENUM.FLOW_READ]) });
      expect(screen.getByLabelText('Name')).toBe(field);
      expect(field).toHaveValue('typed');
      expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();

      const refresh = vi.fn(async () => {
        seedAuth({ userPermissions: may([PermissionENUM.FLOW_EDIT]) });
        return 'token';
      });
      seedAuth({ refreshAccessToken: refresh });
      expect(screen.getByText(KEPT)).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
      await waitFor(() => expect(screen.queryByText(KEPT)).not.toBeInTheDocument());
      expect(screen.getByLabelText('Name')).toBe(field);
      expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    });

    it('keeps a token in a dialog until the dialog is closed', async () => {
      function Page() {
        const [open, setOpen] = useState(true);
        return <><p>page</p><FormDialog open={open} onClose={() => {}} title="Token" footer={<button onClick={() => setOpen(false)}>Done</button>}>TOKEN-once</FormDialog></>;
      }
      show(<Page />);
      setAuth({ userPermissions: may([PermissionENUM.FLOW_READ]) });
      expect(await screen.findByRole('dialog')).toHaveTextContent(/What is on the screen stays.*TOKEN-once/);
      await userEvent.click(screen.getByRole('button', { name: 'Done' }));
      expect(await screen.findByText(/not authorized/i)).toBeInTheDocument();
      expect(screen.queryByText('page')).not.toBeInTheDocument();
    });

    it.each<[string, Partial<AuthStore>]>([
      ['a sign-out', { user: null, userPermissions: [], isAuthenticated: false }],
      ['another person', { user: { ...person, userId: 'u-2' }, userPermissions: may([PermissionENUM.FLOW_READ]) }],
      ['another organization', { userPermissions: may([PermissionENUM.FLOW_READ], OTHER_ORG) }],
    ])('keeps nothing after %s', async (_name, state) => {
      show(form);
      await userEvent.type(screen.getByLabelText('Name'), 'typed');
      setAuth(state);
      expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
      expect(screen.queryByText(KEPT)).not.toBeInTheDocument();
    });

    it('keeps nothing where there is nothing to lose', () => {
      show(form);
      setAuth({ userPermissions: may([PermissionENUM.FLOW_READ]) });
      expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
    });
  });
});
