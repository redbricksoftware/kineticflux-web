import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { EvalRoute } from './EvalRoute';
import type * as EvalSvcUi from '@kineticflux/eval-svc-ui';

// Mock EvalAdminConsole so we're not pulling in the full eval-svc-ui tree.
vi.mock('@kineticflux/eval-svc-ui', async (importOriginal) => {
  const actual = await importOriginal<typeof EvalSvcUi>();
  return {
    ...actual,
    EvalAdminConsole: () => <div data-testid="eval-admin-console" />,
  };
});

// Mutable auth state — tests reconfigure via setHasPlatformAdmin.
let hasPlatformAdmin = false;

vi.mock('@/auth/authStore', () => ({
  useAuthStore: <T,>(sel: (s: { hasPermission: (orgId: string | null, p: PermissionENUM) => boolean }) => T) =>
    sel({
      hasPermission: (_orgId, p) =>
        hasPlatformAdmin && p === PermissionENUM.PLATFORM_ADMIN,
    }),
}));

function renderRoute(initialPath = '/admin/eval') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/admin/eval/*" element={<EvalRoute />} />
        <Route path="/403" element={<div data-testid="not-authorized" />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('EvalRoute', () => {
  it('redirects to /403 when user lacks PLATFORM_ADMIN', () => {
    hasPlatformAdmin = false;
    renderRoute();
    expect(screen.getByTestId('not-authorized')).toBeDefined();
    expect(screen.queryByTestId('eval-admin-console')).toBeNull();
  });

  it('renders EvalAdminPage when user has PLATFORM_ADMIN', () => {
    hasPlatformAdmin = true;
    renderRoute();
    expect(screen.getByTestId('eval-admin-console')).toBeDefined();
    expect(screen.queryByTestId('not-authorized')).toBeNull();
  });
});
