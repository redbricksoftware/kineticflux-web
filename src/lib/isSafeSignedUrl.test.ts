import { describe, it, expect } from 'vitest';
import { isSafeSignedUrl, isSafeHelpUrl } from './isSafeSignedUrl';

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
  ])('rejects %s', (_label, url) => {
    expect(isSafeHelpUrl(url)).toBe(false);
  });
});
