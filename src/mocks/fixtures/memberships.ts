import { RoleENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { ACME_ORG_ID, GLOBEX_ORG_ID } from './organizations';

export interface MockMembership {
  roleMembershipId: string;
  userId: string;
  organizationId: string | null; // null = platform-level
  roleENUM: RoleENUM;
  isActive: boolean;
  createdAt: string;
}

export const mockMemberships: MockMembership[] = [
  // Platform-level
  { roleMembershipId: 'm-super',     userId: '11111111-1111-1111-1111-111111111111', organizationId: null,         roleENUM: RoleENUM.SUPER_ADMIN,    isActive: true,  createdAt: '2026-04-01T00:00:00Z' },
  { roleMembershipId: 'm-platform',  userId: '22222222-2222-2222-2222-222222222222', organizationId: null,         roleENUM: RoleENUM.PLATFORM_ADMIN, isActive: true,  createdAt: '2026-04-02T00:00:00Z' },
  // Acme
  { roleMembershipId: 'm-bryce-acme',userId: '33333333-3333-3333-3333-333333333333', organizationId: ACME_ORG_ID,  roleENUM: RoleENUM.OWNER,          isActive: true,  createdAt: '2026-04-05T00:00:00Z' },
  { roleMembershipId: 'm-alice-acme',userId: '44444444-4444-4444-4444-444444444444', organizationId: ACME_ORG_ID,  roleENUM: RoleENUM.ADMIN,          isActive: true,  createdAt: '2026-04-14T00:00:00Z' },
  { roleMembershipId: 'm-diana-acme',userId: '55555555-5555-5555-5555-555555555555', organizationId: ACME_ORG_ID,  roleENUM: RoleENUM.OPERATOR,       isActive: true,  createdAt: '2026-04-22T00:00:00Z' },
  // Globex
  { roleMembershipId: 'm-eve-globex',userId: '66666666-6666-6666-6666-666666666666', organizationId: GLOBEX_ORG_ID,roleENUM: RoleENUM.VIEWER,         isActive: false, createdAt: '2026-04-30T00:00:00Z' },
];

export function findMembershipsByUserId(userId: string): MockMembership[] {
  return mockMemberships.filter((m) => m.userId === userId);
}

export function findMembershipsByOrgId(orgId: string): MockMembership[] {
  return mockMemberships.filter((m) => m.organizationId === orgId);
}
