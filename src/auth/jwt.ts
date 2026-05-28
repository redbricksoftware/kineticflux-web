import { decodeJwt } from 'jose';
import type { PermissionENUM } from '@kineticflux/shared-dto/enums/index';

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

// Tolerate small client/server clock differences so startup rehydrate doesn't
// throw (and bounce the user to /login) when the local clock is a few seconds
// ahead. A token within this window still decodes; the refresh timer / next API
// call re-mints it. The backend remains the source of truth on expiry.
const CLOCK_SKEW_TOLERANCE_MS = 30_000;

export function decodeAccessToken(token: string): DecodedAccessToken {
  const decoded = decodeJwt(token) as unknown as DecodedAccessToken;
  if (!decoded.sub || !Array.isArray(decoded.userPermissions)) {
    throw new Error('Malformed access token');
  }
  // Reject expired tokens at decode time so stale claims never drive UI
  // permission rendering. The backend rejects expired tokens too, but failing
  // here surfaces the issue before the next API call. A 30s skew tolerance
  // keeps a slightly-fast local clock from throwing during rehydrate.
  if (typeof decoded.exp === 'number' && decoded.exp * 1000 + CLOCK_SKEW_TOLERANCE_MS < Date.now()) {
    throw new Error('Access token expired');
  }
  return decoded;
}
