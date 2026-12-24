import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { EvalRoute } from './EvalRoute';

// Mock EvalAdminConsole so we're not pulling in the full eval-svc-ui tree.
// EvalAdminPage only imports EvalAdminConsole from this package (see
// EvalAdminPage.tsx), so a self-contained stub is all this test needs — no
// importOriginal() passthrough. eval-svc-ui's dist bundle registers its i18n
// namespace as an import-time side effect against the shared i18next
// singleton (registerEvalSvcI18n() calls instance.addResourceBundle()); under
// WEB-PERF-002's lazy, per-test-file-isolated i18next (vitest.config.ts
// server.deps.inline), loading the real module via importOriginal() here hit
// an instance that hadn't run through i18next's own init() yet, so
// addResourceBundle wasn't attached. Skipping the real module entirely
// sidesteps that path (and matches this test's own stated intent — it never
// needed anything else from the real module).
vi.mock('@redbricksoftware/eval-svc-ui', () => ({
  EvalAdminConsole: () => <div data-testid="eval-admin-console" />,
}));

// Mutable auth state — tests reconfigure via setHasPlatformAdmin.
let hasPlatformAdmin = false;

// EvalAdminPage nests RequireAuthReady (FU-2 defense-in-depth gate) inside
// EvalAdminConsole, so the mocked store must also carry accessToken/
// isRefreshing — a settled, non-refreshing token — or that gate would render
// its own loading state instead of the stubbed console.
vi.mock('@/auth/authStore', () => ({
  useAuthStore: <T,>(
    sel: (s: {
      hasPermission: (orgId: string | null, p: PermissionENUM) => boolean;
      accessToken: string | null;
      isRefreshing: boolean;
    }) => T,
  ) =>
    sel({
      hasPermission: (_orgId, p) =>
        hasPlatformAdmin && p === PermissionENUM.PLATFORM_ADMIN,
      accessToken: 'test-token',
      isRefreshing: false,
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
