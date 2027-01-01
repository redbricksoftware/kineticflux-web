import type { RoleENUM } from '@kineticflux/shared-dto/enums/index';
import type { AuthUser } from '@/auth/authStore';

export type InvitationListStatus = 'pending' | 'expired' | 'invalid';

export interface OrganizationInvitationItem {
  invitationId: string;
  email: string;
  roleENUM: RoleENUM;
  invitedByUserId: string;
  invitedByName: string;
  expiresAt: string;
  createdAt: string;
  status: InvitationListStatus;
}

export interface OrganizationInvitationListResponse {
  items: OrganizationInvitationItem[];
  mailSetUp: boolean;
  grantableRoles: RoleENUM[];
}

export interface OrganizationInvitationMutationResponse extends OrganizationInvitationItem {
  mailSetUp: boolean;
  invitationSent: boolean;
}

export type InvitationPreviewResponse =
  | { status: 'invalid' | 'used' | 'expired' }
  | {
      status: 'valid';
      organizationName: string;
      roleENUM: RoleENUM;
      email: string;
      expiresAt: string;
      hasAccount: boolean;
    };

export interface AcceptedInvitationResponse {
  organizationId: string;
  roleENUM: RoleENUM;
  roleMembershipId: string;
}

export interface AcceptedNewInvitationResponse extends AcceptedInvitationResponse {
  accessToken: string;
  user: AuthUser;
}
