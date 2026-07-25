import { describe, it, expect } from 'vitest';
import {
  isSafeSignedUrl,
  isSafeHelpUrl,
  isSafePathRedirect,
  ARTIFACT_SIGNED_URL_ALLOWED_HOST_SUFFIXES,
} from './isSafeSignedUrl';

describe('ARTIFACT_SIGNED_URL_ALLOWED_HOST_SUFFIXES (WEB-SEC-024)', () => {
  it('accepts a real S3 virtual-hosted-style URL', () => {
    expect(
      isSafeSignedUrl('https://my-bucket.s3.us-east-1.amazonaws.com/obj?sig=x', ARTIFACT_SIGNED_URL_ALLOWED_HOST_SUFFIXES),
    ).toBe(true);
  });

  it('rejects an arbitrary https host even though the scheme is fine', () => {
    expect(
      isSafeSignedUrl('https://evil.com/obj', ARTIFACT_SIGNED_URL_ALLOWED_HOST_SUFFIXES),
    ).toBe(false);
  });
});

describe('isSafeSignedUrl', () => {
  it('accepts https URLs', () => {
    expect(isSafeSignedUrl('https://bucket.s3.amazonaws.com/obj?sig=abc')).toBe(true);
  });

  it.each([
    ['http (cleartext)', 'http://bucket.s3.amazonaws.com/obj'],
    ['ftp', 'ftp://host/obj'],
    ['javascript', 'javascript:alert(1)'],
    ['data', 'data:text/html,<script>alert(1)</script>'],
    ['relative path', '/manual.html'],
    ['garbage', 'not a url'],
    ['empty', ''],
  ])('rejects %s', (_label, url) => {
    expect(isSafeSignedUrl(url)).toBe(false);
  });

  // WEB-SEC-024: optional host allowlist layered on top of the scheme check.
  describe('with allowedHostSuffixes', () => {
    it('accepts a host that exactly matches a suffix', () => {
      expect(isSafeSignedUrl('https://amazonaws.com/obj', ['amazonaws.com'])).toBe(true);
    });

    it('accepts a subdomain of an allowed suffix', () => {
      expect(isSafeSignedUrl('https://bucket.s3.amazonaws.com/obj', ['amazonaws.com'])).toBe(true);
    });

    it('rejects a host that is not a suffix match', () => {
      expect(isSafeSignedUrl('https://evil.com/obj', ['amazonaws.com'])).toBe(false);
    });

    it('rejects a lookalike host that merely contains the suffix as a substring', () => {
      // "notamazonaws.com" ends with "amazonaws.com" as a raw string but is a
      // DIFFERENT registrable domain — the suffix match must be dot-anchored.
      expect(isSafeSignedUrl('https://notamazonaws.com/obj', ['amazonaws.com'])).toBe(false);
    });

    it('is case-insensitive on both host and suffix', () => {
      expect(isSafeSignedUrl('https://Bucket.S3.AMAZONAWS.COM/obj', ['amazonaws.com'])).toBe(true);
    });

    it('still enforces https even when the host matches', () => {
      expect(isSafeSignedUrl('http://bucket.s3.amazonaws.com/obj', ['amazonaws.com'])).toBe(false);
    });

    it('falls back to scheme-only behavior when the list is empty', () => {
      expect(isSafeSignedUrl('https://anyhost.example/obj', [])).toBe(true);
    });
  });
});

describe('isSafeHelpUrl', () => {
  it('accepts https and http and same-origin paths', () => {
    expect(isSafeHelpUrl('https://docs.example.com/x')).toBe(true);
    expect(isSafeHelpUrl('http://docs.example.com/x')).toBe(true);
    expect(isSafeHelpUrl('/manual.html#section')).toBe(true);
  });

  it.each([
    ['protocol-relative', '//evil.com'],
    ['javascript', 'javascript:alert(1)'],
    ['data', 'data:text/html,x'],
    ['empty', ''],
    // WEB-SEC-006: the WHATWG URL parser normalizes `\` to `/` for special
    // schemes, so a browser resolving href="/\evil.com" against the current
    // page (base=document) treats it as "//evil.com" — protocol-relative —
    // and navigates cross-origin to https://evil.com/, even though the raw
    // string naively "starts with / and not //".
    ['backslash bypass (leading)', '/\\evil.com'],
    ['backslash bypass (mid-path)', '/manual.html/\\evil.com'],
  ])('rejects %s', (_label, url) => {
    expect(isSafeHelpUrl(url)).toBe(false);
  });
});

describe('isSafePathRedirect (WEB-SEC-006)', () => {
  it('accepts a plain path-relative target', () => {
    expect(isSafePathRedirect('/flows/123')).toBe(true);
  });

  it.each([
    ['protocol-relative', '//evil.com'],
    ['backslash bypass', '/\\evil.com'],
    ['backslash bypass, mixed', '/a/\\evil.com'],
    ['absolute URL', 'https://evil.com'],
    ['not path-relative', 'evil.com'],
    ['empty', ''],
  ])('rejects %s', (_label, url) => {
    expect(isSafePathRedirect(url)).toBe(false);
  });
});
