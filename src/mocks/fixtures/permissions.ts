import { PermissionENUM, RoleENUM } from '@kineticflux/shared-dto/enums/index';

export const ROLE_PERMISSIONS: Record<RoleENUM, PermissionENUM[]> = {
  [RoleENUM.VIEWER]: [PermissionENUM.ORGANIZATION_READ, PermissionENUM.FLOW_READ],
  [RoleENUM.MEMBER]: [PermissionENUM.ORGANIZATION_READ, PermissionENUM.FLOW_READ, PermissionENUM.FLOW_EDIT, PermissionENUM.FLOW_EXECUTE, PermissionENUM.FLOW_PUBLISH, PermissionENUM.FLOW_DELETE],
  [RoleENUM.OPERATOR]: [PermissionENUM.ORGANIZATION_READ, PermissionENUM.FLOW_READ, PermissionENUM.FLOW_EXECUTE],
  [RoleENUM.ADMIN]: [
    PermissionENUM.ORGANIZATION_READ, PermissionENUM.ORGANIZATION_UPDATE,
    PermissionENUM.FLOW_READ, PermissionENUM.FLOW_EDIT, PermissionENUM.FLOW_EXECUTE,
    PermissionENUM.MEMBERSHIP_MANAGE, PermissionENUM.SECRET_MANAGE,
  ],
  [RoleENUM.OWNER]: [
    PermissionENUM.ORGANIZATION_READ, PermissionENUM.ORGANIZATION_UPDATE, PermissionENUM.ORGANIZATION_DELETE,
    // FLOW_DELETE was missing here (WEB-QUAL-034): svc's real GRANT_MATRIX
    // (svc/src/auth/seeds/rbacSeed.service.ts) grants it to
    // MEMBER/ADMIN/OWNER/PLATFORM_ADMIN/SUPER_ADMIN; this mock fixture had it
    // on none of them, so the Delete-flow path was untestable for every mock
    // user. Added here only (the role e2e/flow-run.spec.ts exercises) to
    // keep this fix minimal — the other roles' gaps are a pre-existing drift
    // this task doesn't otherwise touch.
    PermissionENUM.FLOW_READ, PermissionENUM.FLOW_EDIT, PermissionENUM.FLOW_EXECUTE, PermissionENUM.FLOW_DELETE,
    PermissionENUM.MEMBERSHIP_MANAGE, PermissionENUM.SECRET_MANAGE,
  ],
  [RoleENUM.PLATFORM_ADMIN]: [
    PermissionENUM.PLATFORM_ADMIN,
    PermissionENUM.ASSIST_PLATFORM_CONFIGURE, PermissionENUM.ASSIST_ORG_CONFIGURE,
    PermissionENUM.ORGANIZATION_READ, PermissionENUM.ORGANIZATION_UPDATE, PermissionENUM.ORGANIZATION_DELETE,
    PermissionENUM.FLOW_READ, PermissionENUM.FLOW_EDIT, PermissionENUM.FLOW_EXECUTE,
    PermissionENUM.MEMBERSHIP_MANAGE, PermissionENUM.SECRET_MANAGE,
  ],
  [RoleENUM.SUPER_ADMIN]: [
    PermissionENUM.SUPER_ADMIN_SUPER_ADMIN, PermissionENUM.PLATFORM_ADMIN,
    PermissionENUM.ORGANIZATION_READ, PermissionENUM.ORGANIZATION_UPDATE, PermissionENUM.ORGANIZATION_DELETE,
    PermissionENUM.FLOW_READ, PermissionENUM.FLOW_EDIT, PermissionENUM.FLOW_EXECUTE,
    PermissionENUM.MEMBERSHIP_MANAGE, PermissionENUM.SECRET_MANAGE,
  ],
};
