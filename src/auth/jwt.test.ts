import { describe, it, expect } from 'vitest';
import { decodeAccessToken } from './jwt';
import { signMockAccessToken } from '@/mocks/fixtures/jwt';

describe('decodeAccessToken', () => {
  it('extracts sub, username, and userPermissions', async () => {
    const token = await signMockAccessToken('33333333-3333-3333-3333-333333333333', 'bryce@acme.com');
    const decoded = decodeAccessToken(token);
    expect(decoded.sub).toBe('33333333-3333-3333-3333-333333333333');
    expect(decoded.username).toBe('bryce@acme.com');
    expect(Array.isArray(decoded.userPermissions)).toBe(true);
  });

  it('throws on a malformed token', () => {
    expect(() => decodeAccessToken('not-a-jwt')).toThrow();
  });

  it('decodes a token within the 30s clock-skew tolerance without throwing', () => {
    const enc = (o: unknown) =>
      btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const nowSec = Math.floor(Date.now() / 1000);
    const token = [
      enc({ alg: 'HS256', typ: 'JWT' }),
      // exp 10s in the past — within the 30s skew window.
      enc({ sub: 'u1', username: 'u1@acme.com', iat: nowSec - 70, exp: nowSec - 10, userPermissions: [] }),
      enc('sig'),
    ].join('.');
    expect(() => decodeAccessToken(token)).not.toThrow();
  });

  it('throws for a token expired beyond the skew tolerance', () => {
    const enc = (o: unknown) =>
      btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const nowSec = Math.floor(Date.now() / 1000);
    const token = [
      enc({ alg: 'HS256', typ: 'JWT' }),
      enc({ sub: 'u1', username: 'u1@acme.com', iat: nowSec - 700, exp: nowSec - 120, userPermissions: [] }),
      enc('sig'),
    ].join('.');
    expect(() => decodeAccessToken(token)).toThrow();
  });

  // Item B: the zod validation must reject a payload whose `exp` is not a
  // number. Before validation this slipped through (`decoded.exp * 1000` → NaN,
  // and `NaN < Date.now()` is false, so an expired/garbage-exp token was
  // silently accepted and fed the refresh timer as `setTimeout(_, NaN)`).
  it('throws when exp is missing or not a number (was silently accepted pre-zod)', () => {
    const enc = (o: unknown) =>
      btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const nowSec = Math.floor(Date.now() / 1000);

    const missingExp = [
      enc({ alg: 'HS256', typ: 'JWT' }),
      enc({ sub: 'u1', username: 'u1@acme.com', iat: nowSec, userPermissions: [] }),
      enc('sig'),
    ].join('.');
    expect(() => decodeAccessToken(missingExp)).toThrow();

    const stringExp = [
      enc({ alg: 'HS256', typ: 'JWT' }),
      enc({ sub: 'u1', username: 'u1@acme.com', iat: nowSec, exp: 'soon', userPermissions: [] }),
      enc('sig'),
    ].join('.');
    expect(() => decodeAccessToken(stringExp)).toThrow();
  });

  it('throws when userPermissions entries are malformed (permissions is a string, not an array)', () => {
    const enc = (o: unknown) =>
      btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const nowSec = Math.floor(Date.now() / 1000);
    const token = [
      enc({ alg: 'HS256', typ: 'JWT' }),
      // permissions is a string, not an array — the structural z.array() check rejects.
      enc({ sub: 'u1', username: 'u1@acme.com', iat: nowSec, exp: nowSec + 600, userPermissions: [{ organizationId: null, permissions: 'FLOW_READ' }] }),
      enc('sig'),
    ].join('.');
    expect(() => decodeAccessToken(token)).toThrow();
  });

  // Svc and web are separate repos with independent shared-dto pins that can
  // transiently diverge. A token carrying a new permission value unknown to
  // web's local enum must NOT crash the decode (which would log the user out).
  // The unknown value is dropped; known ones survive; exp/structure still strict.
  it('tolerates unknown permission strings (svc/web pin skew) by dropping them gracefully', () => {
    const enc = (o: unknown) =>
      btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const nowSec = Math.floor(Date.now() / 1000);
    const token = [
      enc({ alg: 'HS256', typ: 'JWT' }),
      enc({
        sub: 'u1',
        username: 'u1@acme.com',
        iat: nowSec,
        exp: nowSec + 600,
        userPermissions: [
          {
            organizationId: 'org-1',
            // Mix a recognised permission with a future/unknown one.
            permissions: ['FLOW_READ', 'TOTALLY_NEW_PERM_FROM_FUTURE_SVC'],
          },
        ],
      }),
      enc('sig'),
    ].join('.');

    // Must not throw.
    const decoded = decodeAccessToken(token);

    // The known permission survives.
    expect(decoded.userPermissions[0]!.permissions).toContain('FLOW_READ');
    // The unknown permission is silently dropped (not present in the output).
    expect(decoded.userPermissions[0]!.permissions).not.toContain('TOTALLY_NEW_PERM_FROM_FUTURE_SVC');
    // Output array is a proper PermissionENUM[] (just the one known value).
    expect(decoded.userPermissions[0]!.permissions).toHaveLength(1);
  });

  it('decodes a valid token whose optional tokenVersion is absent', () => {
    const enc = (o: unknown) =>
      btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const nowSec = Math.floor(Date.now() / 1000);
    const token = [
      enc({ alg: 'HS256', typ: 'JWT' }),
      enc({ sub: 'u1', username: 'u1@acme.com', iat: nowSec, exp: nowSec + 600, userPermissions: [] }),
      enc('sig'),
    ].join('.');
    const decoded = decodeAccessToken(token);
    expect(decoded.exp).toBe(nowSec + 600);
    expect(decoded.tokenVersion).toBeUndefined();
  });
});
