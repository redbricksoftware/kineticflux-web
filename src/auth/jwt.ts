import { decodeJwt } from 'jose';
import type { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';

export interface DecodedAccessToken {
  sub: string;
  username: string;
  iat: number;
  exp: number;
  tokenVersion: number;
  userPermissions: { organizationId: string | null; permissions: PermissionENUM[] }[];
}

export function decodeAccessToken(token: string): DecodedAccessToken {
  const decoded = decodeJwt(token) as unknown as DecodedAccessToken;
  if (!decoded.sub || !Array.isArray(decoded.userPermissions)) {
    throw new Error('Malformed access token');
  }
  return decoded;
}
