import type { RoleENUM } from '@kineticflux/shared-dto/enums/index';

/**
 * Frontend-only response shapes. We mirror the backend DTOs here as plain
 * TypeScript interfaces because the shared-dto package exports them as
 * decorated classes (TypeORM/class-validator), which we don't want to pull
 * into the runtime bundle on the frontend.
 */

export interface AdminUserSummary {
  userId: string;
  emailOrUserName: string;
  name: string;
  isAccountActive: boolean;
  preferredLanguage?: string;
  preferredTheme?: string;
  createdAt: string;
  /** null when the user has no platform-level role. */
  platformRole: RoleENUM | null;
}

export interface AdminUserMembership {
  roleMembershipId: string;
  roleENUM: RoleENUM;
  organizationId: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface AdminUserDetail extends AdminUserSummary {
  memberships: AdminUserMembership[];
  /** False also for a password that staff chose. Until it is true, the link to set one can be sent. */
  hasOwnPassword: boolean;
}

// PaginatedEnvelope shared in @/api/lib/list-envelope (used by orgs too).
export type { PaginatedEnvelope } from '@/api/lib/list-envelope';

export type UserStatusFilter = 'active' | 'inactive' | undefined;
export type PlatformRoleFilter = 'PLATFORM_ADMIN' | 'SUPER_ADMIN' | 'NONE' | undefined;

export interface ListUsersParams {
  search?: string;
  page?: number;
  pageSize?: number;
  status?: UserStatusFilter;
  platformRole?: PlatformRoleFilter;
}

export interface CreateUserPayload {
  emailOrUserName: string;
  name: string;
}

/** Whether the email with the link to set a password went out (D35). */
export interface SetPasswordLinkResult {
  setPasswordLinkSent: boolean;
  /** False where the server only logs its emails: sending again does not help until that is changed. */
  mailSetUp: boolean;
}

export type CreatedUser = AdminUserSummary & SetPasswordLinkResult;

export interface UpdateUserPayload {
  name?: string;
  isAccountActive?: boolean;
}

export interface GrantPlatformRolePayload {
  roleENUM: RoleENUM;
}

export interface CloseAdministratorPayload {
  /** 10 to 1000 characters. Kept in the audit log. */
  reason: string;
  /** One for each organization that the account is the last administrator or owner of. */
  newOwners: Array<{ organizationId: string; email: string }>;
}

/** How many members were told by email, and how many could not be. */
export interface ClosedAdministrator {
  userId: string;
  told: number;
  notTold: number;
  /** What goes on working without the account. An older svc does not say it. */
  machineAccess?: MachineAccess[];
}

/** Signs in with a secret of its own, which the closed person made or could have made (svc-992-02). */
export interface MachineAccess {
  organizationId: string;
  kind: 'MCP_CLIENT' | 'AGENT';
  id: string;
  name: string;
}
