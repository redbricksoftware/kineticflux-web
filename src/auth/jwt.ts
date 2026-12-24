import { z } from 'zod';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';

const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

function decodeJwtPayload(token: string): Record<string, unknown> {
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) {
    throw new Error('Invalid JWT');
  }
  const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const decoded: unknown = JSON.parse(utf8Decoder.decode(bytes));
  if (decoded === null || typeof decoded !== 'object' || Array.isArray(decoded)) {
    throw new Error('Invalid JWT payload');
  }
  return decoded as Record<string, unknown>;
}

// SECURITY: decodeJwt() does not verify the signature. The decoded payload is
// used ONLY to render UI affordances (show/hide nav items, enable/disable
// buttons) — every mutating action is re-authorized by svc against the
// signed token. A forged or tampered token will pass this decode but will be
// rejected by the backend. Keep this in mind before introducing any
// security-sensitive behavior keyed off these claims client-side.

// Validate the decoded payload at the trust boundary instead of trusting an
// `as unknown as DecodedAccessToken` double-cast. The refresh timer keys off
// `exp` (see useTokenRefresh); a non-numeric/absent `exp` used to slip through
// the cast and produce `setTimeout(_, NaN)`.
//
// Permission values: svc and web are SEPARATE repos with independent
// `@kineticflux/shared-dto` pins that can transiently diverge — web's pin
// demonstrably lags svc at times. If the token carries a permission string
// that isn't in web's local PermissionENUM, a strict nativeEnum parse would
// throw the ENTIRE decode → the user bounces to /login until web catches up.
// Client-side permissions only drive UI affordances (show/hide nav); the
// backend enforces real RBAC. So we accept `string[]` and DROP unknown values
// at transform time, keeping only the ones we recognise. The structural
// constraint (permissions must BE an array) stays strict.
const PERMISSION_VALUES = new Set<string>(Object.values(PermissionENUM));

const userPermissionEntrySchema = z.object({
  organizationId: z.string().nullable(),
  permissions: z
    .array(z.string())
    .transform((arr) => arr.filter((p): p is PermissionENUM => PERMISSION_VALUES.has(p))),
});

const decodedAccessTokenSchema = z.object({
  sub: z.string().min(1),
  username: z.string(),
  // `iat`/`tokenVersion` are not consumed by the client refresh path and real
  // tokens may omit them in test / legacy shapes, so they stay optional.
  iat: z.number().optional(),
  // When the session began. A refresh keeps it, unlike `iat`.
  auth_time: z.number().optional(),
  exp: z.number(),
  tokenVersion: z.number().optional(),
  userPermissions: z.array(userPermissionEntrySchema),
});

// The validated payload shape, inferred straight from the schema so it can
// never drift from what we actually parse.
export type DecodedAccessToken = z.infer<typeof decodedAccessTokenSchema>;

// Tolerate small client/server clock differences so startup rehydrate doesn't
// throw (and bounce the user to /login) when the local clock is a few seconds
// ahead. A token within this window still decodes; the refresh timer / next API
// call re-mints it. The backend remains the source of truth on expiry.
const CLOCK_SKEW_TOLERANCE_MS = 30_000;

export function decodeAccessToken(token: string): DecodedAccessToken {
  // decodeJwt itself throws on a structurally-invalid JWT; the zod parse below
  // throws on a structurally-valid JWT whose payload claims are the wrong shape.
  // Every caller already treats a throw as "bad token" (authStore rehydrate /
  // login + useTokenRefresh both wrap this in try/catch and keep the session
  // safe), so we preserve the throwing contract rather than returning null.
  const raw = decodeJwtPayload(token);
  const parsed = decodedAccessTokenSchema.parse(raw);

  // Reject expired tokens at decode time so stale claims never drive UI
  // permission rendering. The backend rejects expired tokens too, but failing
  // here surfaces the issue before the next API call. A 30s skew tolerance
  // keeps a slightly-fast local clock from throwing during rehydrate.
  if (parsed.exp * 1000 + CLOCK_SKEW_TOLERANCE_MS < Date.now()) {
    throw new Error('Access token expired');
  }

  return parsed;
}
