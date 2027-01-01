import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type * as ReactRouter from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { Sidebar } from '../Sidebar';

const mockNavigate = vi.fn();
vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof ReactRouter>('react-router');
  return { ...actual, useNavigate: () => mockNavigate };
});

// Mutable state read by the hoisted vi.mock factory below.
// Tests reset / reconfigure via `setAuth(...)`.
const mockState: {
  permissions: PermissionENUM[];
  isPlatformAdmin: boolean;
} = { permissions: [PermissionENUM.FLOW_EDIT], isPlatformAdmin: false };

function setAuth(next: Partial<typeof mockState>) {
  Object.assign(mockState, next);
}

vi.mock('@/auth/authStore', () => ({
  useAuthStore: <T,>(sel: (s: {
    userPermissions: { organizationId: string | null; permissions: PermissionENUM[] }[];
    hasPermission: (orgId: string | null, p: PermissionENUM) => boolean;
  }) => T) =>
    sel({
      userPermissions: [{ organizationId: 'org-1', permissions: mockState.permissions }],
      hasPermission: (orgId, p) => {
        if (orgId === null) return mockState.isPlatformAdmin && p === PermissionENUM.PLATFORM_ADMIN;
        return mockState.permissions.includes(p);
      },
    }),
}));

// Mutable flow list read by the hoisted vi.mock factory below.
const mockFlows: { data: unknown[] } = { data: [] };

vi.mock('@/api/flows/useListFlows', () => ({
  useListFlows: () => ({ data: mockFlows.data }),
}));

function makeFlow(i: number, updatedAt: string) {
  return {
    flowId: `flow-${i}`,
    name: `Flow ${i}`,
    isActive: true,
    gradient: null,
    createdAt: updatedAt,
    updatedAt,
  };
}

function renderSidebar(path = '/flows') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // Use /flows so useActiveOrgId treats the path as org-scoped and resolves
  // the primary org from authStore (org-1 from the mock permissions).
  return render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={qc}>
        <Sidebar />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe('Sidebar', () => {
  beforeEach(() => {
    setAuth({ permissions: [PermissionENUM.FLOW_EDIT], isPlatformAdmin: false });
    mockNavigate.mockReset();
    mockFlows.data = [];
  });

  it('caps the nav flow list at the 10 most recently updated flows', () => {
    // 15 active flows, flow-15 newest → flow-1 oldest.
    mockFlows.data = Array.from({ length: 15 }, (_, i) =>
      makeFlow(i + 1, new Date(Date.UTC(2026, 0, i + 1)).toISOString()),
    );
    renderSidebar();
    const flowLinks = screen
      .getAllByRole('link')
      .filter((l) => /^\/flows\/flow-\d+$/.test(l.getAttribute('href') ?? ''));
    // Newest first; the 5 oldest (flow-1..flow-5) are dropped.
    expect(flowLinks.map((l) => l.getAttribute('href'))).toEqual(
      Array.from({ length: 10 }, (_, i) => `/flows/flow-${15 - i}`),
    );
    // The count badge still reports the full total.
    expect(screen.getByText('15')).toBeTruthy();
    // Slack-pattern footer: "See all" links to the full list page.
    const seeAll = screen.getByRole('link', { name: /see all 15 flows/i });
    expect(seeAll.getAttribute('href')).toBe('/flows');
  });

  it('counts only active flows in the Flows badge when some flows are disabled', () => {
    mockFlows.data = [
      makeFlow(1, '2026-01-01T00:00:00Z'),
      makeFlow(2, '2026-01-02T00:00:00Z'),
      { ...makeFlow(3, '2026-01-03T00:00:00Z'), isActive: false },
    ];
    renderSidebar();
    expect(screen.getByText('2')).toBeInTheDocument();
  });

  it('omits the "See all" row when every flow already fits in the nav', () => {
    mockFlows.data = Array.from({ length: 3 }, (_, i) =>
      makeFlow(i + 1, new Date(Date.UTC(2026, 0, i + 1)).toISOString()),
    );
    renderSidebar();
    expect(screen.queryByRole('link', { name: /see all/i })).toBeNull();
  });

  it('navigates to /flows?new=1 when New Flow is clicked', () => {
    renderSidebar();
    fireEvent.click(screen.getByRole('button', { name: /new flow/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/flows?new=1');
  });

  it('shows the org "Token usage" link when user is an org member', () => {
    renderSidebar();
    fireEvent.click(screen.getByRole('button', { name: /settings/i }));
    const link = screen.getByRole('link', { name: /token usage/i });
    expect(link.getAttribute('href')).toBe('/organizations/org-1/settings/usage');
  });

  it.each(['/settings/profile', '/admin/users', '/platform'])('keeps the links to the own organization on %s (web-011-04)', (path) => {
    mockFlows.data = [makeFlow(1, '2026-01-01T00:00:00Z')];
    setAuth({ permissions: [PermissionENUM.FLOW_EDIT, PermissionENUM.FLOW_READ] });
    renderSidebar(path);
    fireEvent.click(screen.getByRole('button', { name: /settings/i }));
    expect(screen.getByRole('link', { name: /token usage/i })).toHaveAttribute('href', '/organizations/org-1/settings/usage');
    expect(screen.getByRole('link', { name: 'Flow 1' })).toBeInTheDocument();
  });

  it('shows the "Token-svc admin" link only to platform admins', () => {
    setAuth({ isPlatformAdmin: true });
    renderSidebar();
    fireEvent.click(screen.getByRole('button', { name: /^admin$/i }));
    const link = screen.getByRole('link', { name: /token-svc admin/i });
    expect(link.getAttribute('href')).toBe('/admin/token-svc');
  });

  it('hides the "Token-svc admin" link from non-admins', () => {
    // Default beforeEach state has isPlatformAdmin=false.
    renderSidebar();
    // Admin section is gated by isAdmin — the link must not render.
    expect(screen.queryByRole('link', { name: /token-svc admin/i })).toBeNull();
  });
});
