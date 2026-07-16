import { describe, it, expect } from 'vitest';
import {
  effectiveSseBase,
  assertSecureSseBase,
  deriveSseGatewayOrigin,
  deriveApiOrigin,
} from '../../config/viteEnvGuard';

describe('effectiveSseBase', () => {
  it('prefers VITE_SSE_GATEWAY_URL, falls back to VITE_API_BASE_URL', () => {
    expect(effectiveSseBase({ VITE_SSE_GATEWAY_URL: 'https://sse.x', VITE_API_BASE_URL: 'https://api.x' })).toBe('https://sse.x');
    expect(effectiveSseBase({ VITE_API_BASE_URL: 'https://api.x' })).toBe('https://api.x');
    expect(effectiveSseBase({})).toBe('');
  });
});

describe('assertSecureSseBase', () => {
  it('throws in production for a cleartext gateway URL', () => {
    expect(() => assertSecureSseBase({ VITE_SSE_GATEWAY_URL: 'http://sse.x' }, 'production')).toThrow(/https/);
  });
  it('throws in production for a cleartext API base fallback (no gateway set)', () => {
    expect(() => assertSecureSseBase({ VITE_API_BASE_URL: 'http://api.x' }, 'production')).toThrow(/https/);
  });
  it('passes for an https base', () => {
    expect(() => assertSecureSseBase({ VITE_SSE_GATEWAY_URL: 'https://sse.x' }, 'production')).not.toThrow();
  });
  it('is a no-op outside production', () => {
    expect(() => assertSecureSseBase({ VITE_SSE_GATEWAY_URL: 'http://sse.x' }, 'development')).not.toThrow();
  });
  it('is a no-op when no base is configured', () => {
    expect(() => assertSecureSseBase({}, 'production')).not.toThrow();
  });
});

describe('deriveSseGatewayOrigin', () => {
  it('returns the origin for a distinct gateway', () => {
    expect(deriveSseGatewayOrigin({ VITE_SSE_GATEWAY_URL: 'https://sse.x:8443/path' })).toBe('https://sse.x:8443');
  });
  it('dedupes the dev-server origin', () => {
    expect(deriveSseGatewayOrigin({ VITE_SSE_GATEWAY_URL: 'http://localhost:5173' })).toBe('');
  });
  it('returns empty for unset or malformed', () => {
    expect(deriveSseGatewayOrigin({})).toBe('');
    expect(deriveSseGatewayOrigin({ VITE_SSE_GATEWAY_URL: 'not a url' })).toBe('');
  });
});

describe('deriveApiOrigin', () => {
  it('derives the origin from VITE_API_BASE_URL', () => {
    expect(deriveApiOrigin({ VITE_API_BASE_URL: 'http://localhost:4000/api' })).toBe('http://localhost:4000');
  });
  it('defaults to localhost:3000 when unset or malformed', () => {
    expect(deriveApiOrigin({})).toBe('http://localhost:3000');
    expect(deriveApiOrigin({ VITE_API_BASE_URL: '::::' })).toBe('http://localhost:3000');
  });
});
