// web-10-F1: RoleBadge color test was tautological — it checked for
// 'gray'/'muted'/'violet' class fragments that existed only because the
// source added a ROLE_EXTRA_CLASS shim to satisfy the test.  The shim has
// been removed and tests now assert the actual Catalyst color classes that
// the Badge component injects.
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { RoleENUM } from '@kineticflux/shared-dto/enums/index';
import { RoleBadge } from './RoleBadge';

// Catalyst Badge generates Tailwind color classes from its `color` prop.
// Mapping: Catalyst color name -> partial Tailwind class that identifies it.
// See src/components/catalyst/badge.tsx `colors` map.
const ROLE_COLOR_CLASSES: Record<RoleENUM, string> = {
  [RoleENUM.OWNER]: 'bg-amber',     // color=amber
  [RoleENUM.ADMIN]: 'bg-blue',      // color=blue
  [RoleENUM.OPERATOR]: 'bg-indigo', // color=indigo
  [RoleENUM.MEMBER]: 'bg-zinc',     // color=zinc
  [RoleENUM.VIEWER]: 'bg-zinc',     // color=zinc — same as MEMBER (read-only roles are identical)
  [RoleENUM.PLATFORM_ADMIN]: 'bg-purple', // color=purple
  [RoleENUM.SUPER_ADMIN]: 'bg-red', // color=red
};

describe('RoleBadge', () => {
  it.each(
    Object.entries(ROLE_COLOR_CLASSES) as [RoleENUM, string][],
  )('renders %s with the real Catalyst color class containing "%s"', (role, expectedClass) => {
    const { container } = render(<RoleBadge role={role} />);
    const span = container.querySelector(`[data-role="${role}"]`);
    expect(span, `span[data-role="${role}"] not found`).not.toBeNull();
    expect(span?.className).toContain(expectedClass);
  });

  it('MEMBER and VIEWER both map to zinc (intentionally same color for read-only roles)', () => {
    const { container: memberCon } = render(<RoleBadge role={RoleENUM.MEMBER} />);
    const { container: viewerCon } = render(<RoleBadge role={RoleENUM.VIEWER} />);
    const member = memberCon.querySelector('[data-role="MEMBER"]');
    const viewer = viewerCon.querySelector('[data-role="VIEWER"]');
    expect(member?.className).toContain('bg-zinc');
    expect(viewer?.className).toContain('bg-zinc');
  });

  it('ADMIN (blue) and OPERATOR (indigo) are visually distinct', () => {
    const { container: adminCon } = render(<RoleBadge role={RoleENUM.ADMIN} />);
    const { container: opCon } = render(<RoleBadge role={RoleENUM.OPERATOR} />);
    const admin = adminCon.querySelector('[data-role="ADMIN"]');
    const op = opCon.querySelector('[data-role="OPERATOR"]');
    expect(admin?.className).toContain('bg-blue');
    expect(op?.className).toContain('bg-indigo');
    // They must NOT share the same color class.
    expect(admin?.className).not.toContain('bg-indigo');
    expect(op?.className).not.toContain('bg-blue');
  });

  it('renders a human label for the role (PLATFORM_ADMIN)', () => {
    const { getByText } = render(<RoleBadge role={RoleENUM.PLATFORM_ADMIN} />);
    expect(getByText(/platform admin/i)).toBeInTheDocument();
  });

  it('renders Unknown badge for null role (custom/non-built-in)', () => {
    const { getByText } = render(<RoleBadge role={null} />);
    expect(getByText(/unknown/i)).toBeInTheDocument();
  });
});
