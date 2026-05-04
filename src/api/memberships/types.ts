import type { RoleENUM } from '@kineticflux/shared-dto/dist/shared/enums';

/**
 * Frontend-only membership response shapes. Server joins user info onto
 * each row so we don't need a separate /admin/users/:id fetch per member.
 */
export interface MembershipSummary {
  roleMembershipId: string;
  userId: string;
  name: string;
  emailOrUserName: string;
  roleENUM: RoleENUM;
  isActive: boolean;
  createdAt: string;
}

// PaginatedEnvelope shared in @/api/lib/list-envelope.
export type { PaginatedEnvelope } from '@/api/lib/list-envelope';

export interface ListMembershipsParams {
  orgId: string;
  search?: string;
  role?: RoleENUM;
  page?: number;
  pageSize?: number;
}

export interface AddMemberPayload {
  userId: string;
  roleENUM: RoleENUM;
}

export interface UpdateMembershipPayload {
  roleENUM?: RoleENUM;
  isActive?: boolean;
}
