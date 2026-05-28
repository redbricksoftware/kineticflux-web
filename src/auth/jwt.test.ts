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
});
