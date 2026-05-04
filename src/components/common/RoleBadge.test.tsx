import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { RoleENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { RoleBadge } from './RoleBadge';

describe('RoleBadge', () => {
  it.each([
    [RoleENUM.OWNER, 'amber'],
    [RoleENUM.ADMIN, 'blue'],
    [RoleENUM.OPERATOR, 'indigo'],
    [RoleENUM.MEMBER, 'gray'],
    [RoleENUM.VIEWER, 'muted'],
    [RoleENUM.PLATFORM_ADMIN, 'violet'],
    [RoleENUM.SUPER_ADMIN, 'red'],
  ])('renders %s with the expected color tier', (role, color) => {
    const { container } = render(<RoleBadge role={role} />);
    const span = container.querySelector(`[data-role="${role}"]`);
    expect(span).not.toBeNull();
    expect(span?.className).toContain(color);
  });

  it('renders a human label for the role', () => {
    const { getByText } = render(<RoleBadge role={RoleENUM.PLATFORM_ADMIN} />);
    expect(getByText(/platform admin/i)).toBeInTheDocument();
  });
});
