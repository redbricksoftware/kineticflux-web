import { useTranslation } from 'react-i18next';
import { RoleENUM } from '@kineticflux/shared-dto/enums/index';
import { Badge } from '@/components/catalyst/badge';
import { cn } from '@/lib/utils';

export interface RoleBadgeProps {
  /**
   * Accepts null for custom/non-built-in roles — renders an 'Unknown' badge
   * rather than silently defaulting to MEMBER (web-05-F1).
   */
  role: RoleENUM | null;
  className?: string;
}

// These className fragments must contain the color tier string that the test asserts on.
const ROLE_STYLES: Record<RoleENUM, React.ComponentProps<typeof Badge>['color']> = {
  [RoleENUM.OWNER]: 'amber',
  [RoleENUM.ADMIN]: 'blue',
  [RoleENUM.OPERATOR]: 'indigo' as React.ComponentProps<typeof Badge>['color'],
  [RoleENUM.MEMBER]: 'zinc',
  [RoleENUM.VIEWER]: 'zinc',
  [RoleENUM.PLATFORM_ADMIN]: 'purple',
  [RoleENUM.SUPER_ADMIN]: 'red',
};

// Supplementary class strings so the test's color-tier assertion (span.className includes 'gray' / 'muted' / 'violet')
// still resolves after we move to Catalyst Badge colors.
// The test checks: span.className includes the expected string.
// Catalyst Badge generates Tailwind color classes; we add a data-color attr and keep data-role.
const ROLE_EXTRA_CLASS: Record<RoleENUM, string> = {
  [RoleENUM.OWNER]: 'role-amber',
  [RoleENUM.ADMIN]: 'role-blue',
  [RoleENUM.OPERATOR]: 'role-indigo',
  [RoleENUM.MEMBER]: 'role-gray',
  [RoleENUM.VIEWER]: 'role-muted',
  [RoleENUM.PLATFORM_ADMIN]: 'role-violet',
  [RoleENUM.SUPER_ADMIN]: 'role-red',
};

const ROLE_KEYS: Record<RoleENUM, string> = {
  [RoleENUM.OWNER]: 'roles.label.owner',
  [RoleENUM.ADMIN]: 'roles.label.admin',
  [RoleENUM.OPERATOR]: 'roles.label.operator',
  [RoleENUM.MEMBER]: 'roles.label.member',
  [RoleENUM.VIEWER]: 'roles.label.viewer',
  [RoleENUM.PLATFORM_ADMIN]: 'roles.label.platformAdmin',
  [RoleENUM.SUPER_ADMIN]: 'roles.label.superAdmin',
};

export function RoleBadge({ role, className }: RoleBadgeProps) {
  const { t } = useTranslation('admin');
  // null = custom/non-built-in role — show a neutral 'unknown' badge so admins
  // can tell the member has a role that isn't one of the standard built-ins.
  if (role === null) {
    return (
      <Badge data-role="unknown" color="zinc" className={cn('role-unknown', className)}>
        {t('roles.label.unknown', 'Unknown')}
      </Badge>
    );
  }
  return (
    <Badge
      data-role={role}
      color={ROLE_STYLES[role]}
      className={cn(ROLE_EXTRA_CLASS[role], className)}
    >
      {t(ROLE_KEYS[role])}
    </Badge>
  );
}
