import { decodeJwt } from 'jose';
import type { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';

// SECURITY: decodeJwt() does not verify the signature. The decoded payload is
// used ONLY to render UI affordances (show/hide nav items, enable/disable
// buttons) — every mutating action is re-authorized by svc against the
// signed token. A forged or tampered token will pass this decode but will be
// rejected by the backend. Keep this in mind before introducing any
// security-sensitive behavior keyed off these claims client-side.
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
  // Reject expired tokens at decode time so stale claims never drive UI
  // permission rendering. The backend rejects expired tokens too, but failing
  // here surfaces the issue before the next API call.
  if (typeof decoded.exp === 'number' && decoded.exp * 1000 < Date.now()) {
    throw new Error('Access token expired');
  }
  return decoded;
}
