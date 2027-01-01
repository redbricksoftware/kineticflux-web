import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { OrgLabel } from './OrgLabel';

let mockOrgData: { name: string } | undefined;

vi.mock('@/auth/useActiveOrgId', () => ({
  useActiveOrgId: () => 'org-123',
}));
vi.mock('@/auth/authStore', () => ({
  useAuthStore: (sel: (s: { hasPermission: () => boolean; userPermissions: never[] }) => unknown) =>
    sel({ hasPermission: () => false, userPermissions: [] }),
}));
vi.mock('@/api/organizations/useGetOrg', () => ({
  useGetOrg: () => ({ data: mockOrgData }),
}));

describe('OrgLabel', () => {
  beforeEach(() => {
    sessionStorage.clear();
    mockOrgData = undefined;
  });

  it('caches the resolved org name and reuses it while loading instead of showing an ellipsis', () => {
    mockOrgData = { name: 'Acme Workspace' };
    const { rerender } = render(<OrgLabel />);
    expect(screen.getByText(/Acme Workspace/)).toBeInTheDocument();

    mockOrgData = undefined;
    rerender(<OrgLabel />);
    expect(screen.getByText(/Acme Workspace/)).toBeInTheDocument();
    expect(screen.queryByText(/…/)).not.toBeInTheDocument();
  });
});
