import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type * as ReactRouter from 'react-router';
import { I18nextProvider } from 'react-i18next';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { setupI18nForTests } from '@/i18n/testUtils';
import i18nInstance from '@/i18n';
import { OrgLabel } from '../OrgLabel';

setupI18nForTests();

const mockNavigate = vi.fn();
vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof ReactRouter>('react-router');
  return { ...actual, useNavigate: () => mockNavigate };
});

interface MockAuthState {
  isPlatformAdmin: boolean;
  userPermissions: { organizationId: string | null; permissions: PermissionENUM[] }[];
}

const mockState: MockAuthState = {
  isPlatformAdmin: false,
  userPermissions: [{ organizationId: 'org-1', permissions: [] }],
};

vi.mock('@/auth/authStore', () => ({
  useAuthStore: <T,>(
    sel: (s: {
      hasPermission: (orgId: string | null, p: PermissionENUM) => boolean;
      userPermissions: { organizationId: string | null; permissions: PermissionENUM[] }[];
    }) => T,
  ) =>
    sel({
      hasPermission: (orgId, p) =>
        orgId === null && p === PermissionENUM.PLATFORM_ADMIN && mockState.isPlatformAdmin,
      userPermissions: mockState.userPermissions,
    }),
}));

vi.mock('@/auth/useActiveOrgId', () => ({
  useActiveOrgId: () => 'org-1',
}));

vi.mock('@/api/organizations/useGetOrg', () => ({
  useGetOrg: () => ({ data: { organizationId: 'org-1', name: 'Acme Corp', slug: 'acme' } }),
}));

vi.mock('@/api/organizations/useListOrgs', () => ({
  useListOrgs: () => ({
    data: {
      items: [
        { organizationId: 'org-1', name: 'Acme Corp', slug: 'acme', isActive: true, memberCount: 5, createdAt: '' },
        { organizationId: 'org-2', name: 'Globex', slug: 'globex', isActive: true, memberCount: 12, createdAt: '' },
      ],
      nextCursor: null,
    },
    isLoading: false,
    isError: false,
  }),
}));

// Stub MemberOrgSwitcherModal so this test is isolated from its own unit tests.
vi.mock('../MemberOrgSwitcherModal', () => ({
  MemberOrgSwitcherModal: ({ open }: { open: boolean }) =>
    open ? <div data-testid="member-switcher-modal">member-modal-open</div> : null,
}));

function renderOrgLabel() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <I18nextProvider i18n={i18nInstance}>
        <MemoryRouter>
          <OrgLabel />
        </MemoryRouter>
      </I18nextProvider>
    </QueryClientProvider>,
  );
}

describe('OrgLabel', () => {
  beforeEach(() => {
    mockState.isPlatformAdmin = false;
    mockState.userPermissions = [{ organizationId: 'org-1', permissions: [] }];
    mockNavigate.mockReset();
  });

  it('renders a static label for non-platform-admin users with a single org', () => {
    renderOrgLabel();
    expect(screen.getByText(/Acme Corp/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /switch organization/i })).not.toBeInTheDocument();
  });

  it('renders a clickable trigger for platform admins', () => {
    mockState.isPlatformAdmin = true;
    mockState.userPermissions = [{ organizationId: null, permissions: [PermissionENUM.PLATFORM_ADMIN] }];
    renderOrgLabel();
    const btn = screen.getByRole('button', { name: /switch organization/i });
    expect(btn).toBeInTheDocument();
    expect(btn).toHaveAttribute('aria-haspopup', 'dialog');
  });

  it('opens the switcher modal and navigates to /admin/organizations/:orgId on row click', async () => {
    mockState.isPlatformAdmin = true;
    mockState.userPermissions = [{ organizationId: null, permissions: [PermissionENUM.PLATFORM_ADMIN] }];
    renderOrgLabel();

    fireEvent.click(screen.getByRole('button', { name: /switch organization/i }));

    // Modal renders with the description, search input, and the two orgs.
    expect(await screen.findByText(/Select an organization to view/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Search organizations/i)).toBeInTheDocument();

    // Acme is current; Globex is the alternative.
    const currentBadges = screen.getAllByText(/Current/i);
    expect(currentBadges.length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('option', { name: /Globex/ }));
    expect(mockNavigate).toHaveBeenCalledWith('/admin/organizations/org-2');
  });

  it('renders a switch trigger for non-admin users who are members of 2+ orgs', () => {
    mockState.isPlatformAdmin = false;
    mockState.userPermissions = [
      { organizationId: 'org-1', permissions: [] },
      { organizationId: 'org-2', permissions: [] },
    ];
    renderOrgLabel();
    const btn = screen.getByRole('button', { name: /switch organization/i });
    expect(btn).toBeInTheDocument();
    expect(btn).toHaveAttribute('aria-haspopup', 'dialog');
  });

  it('opens the member switcher modal when the trigger is clicked for multi-org members', () => {
    mockState.isPlatformAdmin = false;
    mockState.userPermissions = [
      { organizationId: 'org-1', permissions: [] },
      { organizationId: 'org-2', permissions: [] },
    ];
    renderOrgLabel();

    fireEvent.click(screen.getByRole('button', { name: /switch organization/i }));

    expect(screen.getByTestId('member-switcher-modal')).toBeInTheDocument();
  });
});
