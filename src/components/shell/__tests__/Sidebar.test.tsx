import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { Sidebar } from '../Sidebar';

const mockNavigate = vi.fn();
vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router');
  return { ...actual, useNavigate: () => mockNavigate };
});

vi.mock('@/auth/authStore', () => ({
  useAuthStore: <T,>(sel: (s: {
    userPermissions: { organizationId: string | null; permissions: PermissionENUM[] }[];
    hasPermission: (orgId: string | null, p: PermissionENUM) => boolean;
  }) => T) =>
    sel({
      userPermissions: [{ organizationId: 'org-1', permissions: [PermissionENUM.FLOW_EDIT] }],
      hasPermission: (_orgId, p) => p === PermissionENUM.FLOW_EDIT,
    }),
}));

vi.mock('@/api/flows/useListFlows', () => ({
  useListFlows: () => ({ data: [] }),
}));

describe('Sidebar', () => {
  it('navigates to /flows?new=1 when New Flow is clicked', () => {
    render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: /new flow/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/flows?new=1');
  });
});
