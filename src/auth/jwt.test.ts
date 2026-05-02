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
});
