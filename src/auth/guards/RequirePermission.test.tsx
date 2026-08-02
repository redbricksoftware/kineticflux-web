import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { setupI18nForTests } from '@/i18n/testUtils';
import { useAuthStore, type AuthStore } from '@/auth/authStore';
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
});
