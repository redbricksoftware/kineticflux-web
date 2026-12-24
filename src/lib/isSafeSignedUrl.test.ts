import { describe, it, expect } from 'vitest';
import {
  isSafeSignedUrl,
  isSafeHelpUrl,
  isSafePathRedirect,
  isSafeOAuthRedirectUri,
  isSafeHostedUrl,
} from './isSafeSignedUrl';

describe('isSafeSignedUrl', () => {
  it('accepts https URLs', () => {
    expect(isSafeSignedUrl('https://bucket.s3.amazonaws.com/obj?sig=abc')).toBe(true);
  });

  it.each([
    ['http (cleartext)', 'http://bucket.s3.amazonaws.com/obj'],
    ['ftp', 'ftp://host/obj'],
    ['a name in front of the host', 'https://bucket.s3.amazonaws.com@evil.example/obj'],
    ['a password in front of the host', 'https://:secret@evil.example/obj'],
    ['javascript', 'javascript:alert(1)'],
    ['data', 'data:text/html,<script>alert(1)</script>'],
    ['relative path', '/manual.html'],
    ['garbage', 'not a url'],
    ['empty', ''],
  ])('rejects %s', (_label, url) => {
    expect(isSafeSignedUrl(url)).toBe(false);
  });

  it('accepts every storage that speaks S3 (web-022-01)', () => {
    expect(isSafeSignedUrl('https://bucket.0123.r2.cloudflarestorage.com/obj?sig=abc')).toBe(true);
    expect(isSafeSignedUrl('https://minio.example.com:9000/bucket/obj?sig=abc')).toBe(true);
  });
});

describe('isSafeHelpUrl', () => {
  it('accepts https and http and same-origin paths', () => {
    expect(isSafeHelpUrl('https://docs.example.com/x')).toBe(true);
    expect(isSafeHelpUrl('http://docs.example.com/x')).toBe(true);
    expect(isSafeHelpUrl('/manual.html#section')).toBe(true);
  });

  // Verified empirically: a backslash only creates a NEW host-switching "//"
  // when it lands immediately after the leading "/" (the position the
  // resolver treats as the start of the authority). A backslash deeper in an
  // already-established path just becomes a redundant internal "//" segment
  // separator and stays same-origin — the authoritative resolution check
  // correctly accepts it rather than over-blocking a harmless path.
  it('accepts a mid-path backslash that stays same-origin', () => {
    expect(isSafeHelpUrl('/manual.html/\\evil.com')).toBe(true);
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
    // Review follow-up: the WHATWG URL parser strips ASCII tab/CR/LF BEFORE
    // any other normalization (including the backslash-to-slash step above),
    // so a backslash-only check misses these entirely — "/\t/evil.com" has no
    // backslash character at all, yet resolves to https://evil.com/.
    ['tab-stripped bypass', '/\t/evil.com'],
    ['newline-stripped bypass', '/\n/evil.com'],
    ['CR-stripped bypass', '/\r/evil.com'],
  ])('rejects %s', (_label, url) => {
    expect(isSafeHelpUrl(url)).toBe(false);
  });
});

describe('isSafePathRedirect (WEB-SEC-006)', () => {
  it('accepts a plain path-relative target', () => {
    expect(isSafePathRedirect('/flows/123')).toBe(true);
  });

  // Verified empirically (node's URL is WHATWG-spec-compliant): only tab
  // (U+0009), LF (U+000A), and CR (U+000D) are stripped by the parser's
  // "remove all ASCII tab or newline" preprocessing step. A DIFFERENT C0
  // control (e.g. vertical tab, NUL) is kept as a literal percent-encoded
  // path character and stays same-origin — the authoritative resolution
  // check must accept THAT case, not reject it (a hand-rolled "reject any
  // control char" blocklist would over-block harmless same-origin paths).
  it('accepts a same-origin path containing a non-stripped C0 control byte', () => {
    expect(isSafePathRedirect('/\x0b/safe-path')).toBe(true);
  });

  // Verified empirically: a backslash only creates a NEW host-switching "//"
  // immediately after the leading "/" — deeper in the path it's just a
  // redundant internal separator and stays same-origin.
  it('accepts a mid-path backslash that stays same-origin', () => {
    expect(isSafePathRedirect('/a/\\evil.com')).toBe(true);
  });

  it.each([
    ['protocol-relative', '//evil.com'],
    ['backslash bypass', '/\\evil.com'],
    ['absolute URL', 'https://evil.com'],
    ['not path-relative', 'evil.com'],
    ['empty', ''],
    // Review follow-up: WHATWG's "remove all ASCII tab or newline" parser
    // step runs before backslash normalization and unconditionally (not just
    // for special schemes) — a hand-rolled backslash-only blocklist misses
    // it. The fix must be authoritative (actual URL resolution + same-origin
    // assertion), not another entry in a hand-rolled character blocklist.
    ['tab-stripped bypass', '/\t/evil.com'],
    ['newline-stripped bypass', '/\n/evil.com'],
    ['CR-stripped bypass', '/\r/evil.com'],
  ])('rejects %s', (_label, url) => {
    expect(isSafePathRedirect(url)).toBe(false);
  });
});

describe('isSafeOAuthRedirectUri', () => {
  it.each([
    'https://app.example.com/callback',
    'http://localhost:3000/callback',
    'http://127.0.0.1:53999/cb',
    'http://[::1]:8080/cb',
    'cursor://anysphere.cursor-retrieval/callback',
    'myapp:oauth-callback',
  ])('accepts %s', (url) => {
    expect(isSafeOAuthRedirectUri(url)).toBe(true);
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'blob:https://example.com/uuid',
    'file:///etc/passwd',
    'about:blank',
    'http://evil.example.com/callback',
    'https://user:pass@app.example.com/callback',
    '',
    'not a url',
  ])('rejects %s', (url) => {
    expect(isSafeOAuthRedirectUri(url)).toBe(false);
  });
});

describe('isSafeHostedUrl', () => {
  it('accepts matching host and subdomain over https', () => {
    expect(isSafeHostedUrl('https://stripe.com/pay', ['stripe.com'])).toBe(true);
    expect(isSafeHostedUrl('https://checkout.stripe.com/c/pay/cs_123', ['stripe.com'])).toBe(true);
  });

  it.each([
    'https://evil-stripe.com/pay',
    'https://stripe.com.evil.com/pay',
    'http://checkout.stripe.com/pay',
    'https://user@checkout.stripe.com/pay',
    'javascript:alert(1)',
    '',
  ])('rejects %s', (url) => {
    expect(isSafeHostedUrl(url, ['stripe.com'])).toBe(false);
  });
});
