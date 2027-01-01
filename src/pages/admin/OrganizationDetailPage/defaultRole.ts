import { RoleENUM } from '@kineticflux/shared-dto/enums/index';

/** Never a role with more rights than MEMBER: those are chosen on purpose, not by leaving the list as it is. */
export function defaultRoleOf(roles: readonly RoleENUM[]): RoleENUM | '' {
  return [RoleENUM.MEMBER, RoleENUM.VIEWER].find((role) => roles.includes(role)) ?? '';
}
