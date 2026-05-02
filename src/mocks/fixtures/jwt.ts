import { SignJWT } from 'jose';
import type { PermissionENUM } from '@integrationbuilder/shared-dto';
import { mockMemberships } from './memberships';
import { ROLE_PERMISSIONS } from './permissions';

const MOCK_SECRET = new TextEncoder().encode('mock-dev-secret-do-not-use-in-prod');

export interface UserPermissionEntry {
  organizationId: string | null;
  permissions: PermissionENUM[];
}

/** Compute userPermissions for a given userId by reading their RoleMemberships. */
export function computeUserPermissions(userId: string): UserPermissionEntry[] {
  const memberships = mockMemberships.filter((m) => m.userId === userId && m.isActive);
  return memberships.map((m) => ({
    organizationId: m.organizationId,
    permissions: ROLE_PERMISSIONS[m.roleENUM],
  }));
}

export async function signMockAccessToken(userId: string, username: string, tokenVersion = 0): Promise<string> {
  return new SignJWT({
    sub: userId,
    username,
    tokenVersion,
    userPermissions: computeUserPermissions(userId),
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('15m')
    .sign(MOCK_SECRET);
}

export function makeMockRefreshToken(): string {
  return Array.from({ length: 32 }, () => Math.random().toString(36).slice(-1)).join('');
}
