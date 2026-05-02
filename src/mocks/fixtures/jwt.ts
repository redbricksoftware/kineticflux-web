import type { PermissionENUM } from '@integrationbuilder/shared-dto';
import { mockMemberships } from './memberships';
import { ROLE_PERMISSIONS } from './permissions';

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

function base64UrlEncode(s: string): string {
  // btoa works in jsdom + browser; in Node 20 it's also available globally.
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Fabricate a JWT for mock purposes.
 *
 * Backend validates the signature; the frontend only decodes (via `decodeJwt`)
 * without verifying. So we don't need a cryptographically real signature here.
 * The fake signature segment is included so the token has the expected three
 * parts (header.payload.signature) and parsers don't reject it.
 *
 * Real backend will of course produce real HS256-signed JWTs.
 */
// eslint-disable-next-line @typescript-eslint/require-await
export async function signMockAccessToken(
  userId: string,
  username: string,
  tokenVersion = 0,
): Promise<string> {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: userId,
      username,
      iat: now,
      exp: now + 15 * 60, // 15m
      tokenVersion,
      userPermissions: computeUserPermissions(userId),
    }),
  );
  const signature = base64UrlEncode('mock-signature-not-cryptographic');
  return `${header}.${payload}.${signature}`;
}

export function makeMockRefreshToken(): string {
  return Array.from({ length: 32 }, () => Math.random().toString(36).slice(-1)).join('');
}
