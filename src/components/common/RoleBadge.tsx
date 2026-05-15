import { useTranslation } from 'react-i18next';
import { RoleENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { cn } from '@/lib/utils';

export interface RoleBadgeProps {
  role: RoleENUM;
  className?: string;
}

const ROLE_STYLES: Record<RoleENUM, string> = {
  [RoleENUM.OWNER]: 'bg-amber-100 text-amber-900 ring-amber-200',
  [RoleENUM.ADMIN]: 'bg-blue-100 text-blue-900 ring-blue-200',
  [RoleENUM.OPERATOR]: 'bg-indigo-100 text-indigo-900 ring-indigo-200',
  [RoleENUM.MEMBER]: 'bg-gray-100 text-gray-900 ring-gray-200',
  [RoleENUM.VIEWER]: 'bg-muted text-muted-fg ring-border',
  [RoleENUM.PLATFORM_ADMIN]: 'bg-violet-100 text-violet-900 ring-violet-200',
  [RoleENUM.SUPER_ADMIN]: 'bg-red-100 text-red-900 ring-red-200',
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
  return (
    <span
      data-role={role}
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset',
        ROLE_STYLES[role],
        className,
      )}
    >
      {t(ROLE_KEYS[role])}
    </span>
  );
}
