import { describe, it, expect } from 'vitest';
import { encodeImpersonationReason, decodeImpersonationReasonForTests } from './reasonTransport';

// WEB-BUG-002: the raw (pre-fix) header assignment
// `headers['X-Impersonation-Reason'] = reason` throws a TypeError the moment
// `reason` contains a character outside the HTTP header ByteString range
// (roughly ISO-8859-1). These cases are exactly the ones that broke before
// the fix — every one of them must now survive an encode -> decode round
// trip byte-for-byte, and the encoded form must always be plain ASCII (safe
// to assign as a header value under any HTTP client).
describe('encodeImpersonationReason', () => {
  const ASCII_SAFE = /^[A-Za-z0-9+/=]*$/;

  it.each([
    ['plain ASCII', 'investigating incident SUP-1234'],
    ['accented Latin', 'Résolution du ticket café — número 42'],
    ['CJK', '正在调查客户报告的问题 顧客からの報告を調査中'],
    ['emoji', 'urgent fix 🔥🚨 for org 🏢 — approved ✅'],
    ['embedded double quotes', 'admin said "do it now" per ticket'],
    ['embedded single quotes + backtick', "it's the customer's `prod` env"],
    ['embedded newlines', 'line one\nline two\r\nline three'],
    ['mixed control-adjacent + unicode', 'tab\there — ключ доступа — 100% done'],
    ['long string at 500 chars', 'x'.repeat(500)],
    ['long string beyond 500 chars (transport must not care — length policy is svc/UI, not this fn)', 'y'.repeat(2000)],
    ['empty string', ''],
    ['astral-plane emoji (surrogate pair)', '𝔘𝔫𝔦𝔠𝔬𝔡𝔢 𝕥𝕖𝕤𝕥 🧑‍💻 pair'],
  ])('round-trips %s byte-for-byte', (_label, reason) => {
    const encoded = encodeImpersonationReason(reason);
    expect(encoded).toMatch(ASCII_SAFE);
    expect(decodeImpersonationReasonForTests(encoded)).toBe(reason);
  });

  it('produces a header-safe value for every character 0x00-0xFFFF sampled densely', () => {
    // Build one string covering a wide spread of code points (control chars,
    // Latin-1 supplement, CJK, emoji-adjacent BMP ranges) in one shot.
    const codepoints = [0x00, 0x09, 0x0a, 0x0d, 0x20, 0x7e, 0x7f, 0x80, 0xa9, 0xff, 0x100, 0x3042, 0x4e2d, 0xffff];
    const reason = codepoints.map((c) => String.fromCodePoint(c)).join('');
    const encoded = encodeImpersonationReason(reason);
    expect(encoded).toMatch(ASCII_SAFE);
    expect(decodeImpersonationReasonForTests(encoded)).toBe(reason);
  });

  it('never throws when setting the result as an actual HTTP header value', () => {
    // This is the literal failure mode WEB-BUG-002 reports: the raw reason
    // thrown into fetch's Headers constructor. Assert the ENCODED form never
    // does — regression pin at the exact API boundary that broke.
    const reason = '🔥 emoji + café + 中文 + "quotes" + \n newline';
    const encoded = encodeImpersonationReason(reason);
    expect(() => new Headers({ 'X-Impersonation-Reason': encoded })).not.toThrow();
    // Sanity: the RAW reason, unencoded, is exactly the pre-fix failure this
    // module exists to prevent — documented here, not asserted against
    // production code (that assertion lives in client.spec.ts's interceptor
    // test, which exercises the real header-set path).
    expect(() => new Headers({ 'X-Impersonation-Reason': reason })).toThrow();
  });
});
