/**
 * WEB-TEST-010: PlatformRoleSection grants/revokes platform-wide admin roles —
 * one of the most security-sensitive surfaces in the app — and had zero
 * tests. The client-side gate here is defense-in-depth (svc's
 * POST /admin/users/:userId/platform-role requires SUPER_ADMIN_SUPER_ADMIN
 * for any grant regardless of what the UI does), but a regression that showed
 * the grant button to non-super callers, dropped the SUPER_ADMIN-only guard,
 * or mis-wired the grant/revoke payload should still fail a test, not ship
 * silently.
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RoleENUM } from '@kineticflux/shared-dto/enums/index';
import type { AdminUserMembership } from '@/api/admin-users/types';
import { PlatformRoleSection } from './PlatformRoleSection';

// ── Mutation mocks ────────────────────────────────────────────────────────────

const mockGrantMutateAsync = vi.fn();
let mockGrantIsPending = false;
vi.mock('@/api/admin-users/useGrantPlatformRole', () => ({
  useGrantPlatformRole: () => ({ mutateAsync: mockGrantMutateAsync, isPending: mockGrantIsPending }),
}));

const mockRevokeMutateAsync = vi.fn();
let mockRevokeIsPending = false;
vi.mock('@/api/admin-users/useRevokePlatformRole', () => ({
  useRevokePlatformRole: () => ({ mutateAsync: mockRevokeMutateAsync, isPending: mockRevokeIsPending }),
}));

// ── Auth store mock ───────────────────────────────────────────────────────────

let callerIsSuper = false;
vi.mock('@/auth/authStore', () => ({
  useAuthStore: (sel: (s: { hasPermission: (orgId: string | null, perm: string) => boolean }) => unknown) =>
    sel({ hasPermission: () => callerIsSuper }),
}));

const mockPush = vi.fn();
vi.mock('@/stores/alertStore', () => ({
  useAlertStore: (sel: (s: { push: typeof mockPush }) => unknown) => sel({ push: mockPush }),
}));

// ── Helpers ───────────────────────────────────────────────────────────────────

const USER_ID = 'user-1';

function makeMembership(overrides: Partial<AdminUserMembership> = {}): AdminUserMembership {
  return {
    roleMembershipId: 'rm-1',
    roleENUM: RoleENUM.PLATFORM_ADMIN,
    organizationId: null,
    isActive: true,
    createdAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  callerIsSuper = false;
  mockGrantIsPending = false;
  mockRevokeIsPending = false;
});

describe('PlatformRoleSection — grant button visibility (web-31-F1)', () => {
  it('hides the grant button when the caller is not SUPER_ADMIN_SUPER_ADMIN', () => {
    callerIsSuper = false;
    render(<PlatformRoleSection userId={USER_ID} memberships={[]} />);
    expect(screen.queryByRole('button', { name: /grant platform role/i })).not.toBeInTheDocument();
  });

  it('shows the grant button when the caller IS SUPER_ADMIN_SUPER_ADMIN', () => {
    callerIsSuper = true;
    render(<PlatformRoleSection userId={USER_ID} memberships={[]} />);
    expect(screen.getByRole('button', { name: /grant platform role/i })).toBeInTheDocument();
  });
});

describe('PlatformRoleSection — grant flow', () => {
  it('a non-super caller cannot select SUPER_ADMIN in the role dropdown (option is disabled)', () => {
    // The grant button is hidden entirely for non-super callers (web-31-F1),
    // so there's no way to open the dialog non-super in real UI flow. Open it
    // as super, then flip the caller non-super, to check the option updates
    // reactively — the same authStore selector the button-visibility gate reads.
    callerIsSuper = true;
    const { rerender } = render(<PlatformRoleSection userId={USER_ID} memberships={[]} />);
    fireEvent.click(screen.getByRole('button', { name: /grant platform role/i }));

    callerIsSuper = false;
    rerender(<PlatformRoleSection userId={USER_ID} memberships={[]} />);

    const superOption = screen.getByRole('option', { name: /super admin \(requires super_admin\)/i }) as HTMLOptionElement;
    expect(superOption.disabled).toBe(true);
  });

  it('surfaces the superAdminOnly error and never calls the mutation if SUPER_ADMIN is force-selected by a non-super caller', async () => {
    callerIsSuper = false;
    const { rerender } = render(<PlatformRoleSection userId={USER_ID} memberships={[]} />);
    // The grant button itself is hidden for non-super callers per web-31-F1 —
    // simulate the caller flipping to super just long enough to open the
    // dialog and select SUPER_ADMIN, then flipping back before submitting,
    // to exercise the onGrant() guard directly rather than only the button
    // visibility gate.
    callerIsSuper = true;
    rerender(<PlatformRoleSection userId={USER_ID} memberships={[]} />);
    fireEvent.click(screen.getByRole('button', { name: /grant platform role/i }));

    const select = screen.getByRole('combobox') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: RoleENUM.SUPER_ADMIN } });

    callerIsSuper = false;
    rerender(<PlatformRoleSection userId={USER_ID} memberships={[]} />);

    fireEvent.click(screen.getByRole('button', { name: /^grant role$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Only SUPER_ADMIN can grant SUPER_ADMIN.');
    expect(mockGrantMutateAsync).not.toHaveBeenCalled();
  });

  it('grants PLATFORM_ADMIN with the correct payload and shows a success toast', async () => {
    callerIsSuper = true;
    mockGrantMutateAsync.mockResolvedValue(undefined);
    render(<PlatformRoleSection userId={USER_ID} memberships={[]} />);
    fireEvent.click(screen.getByRole('button', { name: /grant platform role/i }));
    fireEvent.click(screen.getByRole('button', { name: /^grant role$/i }));

    // Dialog closes only after the mutateAsync promise resolves AND its
    // continuation (pushAlert + setGrantOpen(false)) runs — wait for that
    // full effect rather than just the mutation call, which happens
    // synchronously before the awaited promise settles.
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /^grant role$/i })).not.toBeInTheDocument();
    });
    expect(mockGrantMutateAsync).toHaveBeenCalledWith({ roleENUM: RoleENUM.PLATFORM_ADMIN });
    expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({ variant: 'success', title: 'Role granted' }));
  });

  it('a SUPER_ADMIN caller can grant SUPER_ADMIN', async () => {
    callerIsSuper = true;
    mockGrantMutateAsync.mockResolvedValue(undefined);
    render(<PlatformRoleSection userId={USER_ID} memberships={[]} />);
    fireEvent.click(screen.getByRole('button', { name: /grant platform role/i }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: RoleENUM.SUPER_ADMIN } });
    fireEvent.click(screen.getByRole('button', { name: /^grant role$/i }));

    await waitFor(() => {
      expect(mockGrantMutateAsync).toHaveBeenCalledWith({ roleENUM: RoleENUM.SUPER_ADMIN });
    });
  });

  it('surfaces the server error message when the grant mutation fails', async () => {
    callerIsSuper = true;
    mockGrantMutateAsync.mockRejectedValue({ response: { data: { message: 'org quota exceeded' } } });
    render(<PlatformRoleSection userId={USER_ID} memberships={[]} />);
    fireEvent.click(screen.getByRole('button', { name: /grant platform role/i }));
    fireEvent.click(screen.getByRole('button', { name: /^grant role$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('org quota exceeded');
    // Dialog stays open on failure so the user can retry.
    expect(screen.getByRole('button', { name: /^grant role$/i })).toBeInTheDocument();
  });
});

describe('PlatformRoleSection — revoke flow', () => {
  it('disables Revoke for a SUPER_ADMIN membership when the caller is not super', () => {
    callerIsSuper = false;
    const membership = makeMembership({ roleENUM: RoleENUM.SUPER_ADMIN });
    render(<PlatformRoleSection userId={USER_ID} memberships={[membership]} />);
    const revokeButton = screen.getByRole('button', { name: /revoke/i });
    expect(revokeButton).toBeDisabled();
    expect(revokeButton).toHaveAttribute('title', 'Only SUPER_ADMIN can revoke SUPER_ADMIN');
  });

  it('enables Revoke for a SUPER_ADMIN membership when the caller IS super', () => {
    callerIsSuper = true;
    const membership = makeMembership({ roleENUM: RoleENUM.SUPER_ADMIN });
    render(<PlatformRoleSection userId={USER_ID} memberships={[membership]} />);
    expect(screen.getByRole('button', { name: /revoke/i })).not.toBeDisabled();
  });

  it('enables Revoke for a PLATFORM_ADMIN membership regardless of caller super status', () => {
    callerIsSuper = false;
    const membership = makeMembership({ roleENUM: RoleENUM.PLATFORM_ADMIN });
    render(<PlatformRoleSection userId={USER_ID} memberships={[membership]} />);
    expect(screen.getByRole('button', { name: /revoke/i })).not.toBeDisabled();
  });

  it('revokes with the membership id and shows a success toast', async () => {
    callerIsSuper = true;
    mockRevokeMutateAsync.mockResolvedValue(undefined);
    const membership = makeMembership({ roleMembershipId: 'rm-42', roleENUM: RoleENUM.SUPER_ADMIN });
    render(<PlatformRoleSection userId={USER_ID} memberships={[membership]} />);

    fireEvent.click(screen.getByRole('button', { name: /revoke/i }));
    fireEvent.click(screen.getByRole('button', { name: /^revoke$/i }));

    await waitFor(() => {
      expect(mockRevokeMutateAsync).toHaveBeenCalledWith('rm-42');
    });
    expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({ variant: 'success', title: 'Role revoked' }));
  });

  it('leaves it to the global alert to say why a revoke was refused, and closes the dialog', async () => {
    callerIsSuper = true;
    mockRevokeMutateAsync.mockRejectedValue({ response: { data: { message: 'membership already inactive' } } });
    const membership = makeMembership({ roleENUM: RoleENUM.SUPER_ADMIN });
    render(<PlatformRoleSection userId={USER_ID} memberships={[membership]} />);

    fireEvent.click(screen.getByRole('button', { name: /revoke/i }));
    fireEvent.click(screen.getByRole('button', { name: /^revoke$/i }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(mockRevokeMutateAsync).toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled(); // src/app/refusedActions.test.tsx
  });

  it('excludes inactive/org-scoped memberships from the platform-roles list', () => {
    callerIsSuper = true;
    const memberships = [
      makeMembership({ roleMembershipId: 'inactive', isActive: false }),
      makeMembership({ roleMembershipId: 'org-scoped', organizationId: 'org-1' }),
    ];
    render(<PlatformRoleSection userId={USER_ID} memberships={memberships} />);
    expect(screen.getByText('No platform roles assigned.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /revoke/i })).not.toBeInTheDocument();
  });
});
