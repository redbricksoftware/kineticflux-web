/**
 * Transport encoding for the X-Impersonation-Reason header.
 *
 * WEB-BUG-002: HTTP header values are restricted to the "ByteString" charset
 * (roughly ISO-8859-1, no control chars) — `XMLHttpRequest.setRequestHeader`
 * and the `Headers` object both throw a `TypeError` the instant the value
 * contains a character outside that range (emoji, CJK, most accents, curly
 * quotes, …). Since the elevation reason is free-text typed by an admin, an
 * impersonated write — the audit-critical path this header exists for —
 * failed outright the moment the reason wasn't plain ASCII/Latin-1.
 *
 * Fix: base64-encode the reason's UTF-8 bytes before setting the header. The
 * result is always a small, fixed ASCII alphabet (A-Za-z0-9+/=), so it can
 * never trip the ByteString restriction regardless of input. svc mirrors
 * this exactly in `platform/utils/impersonationReasonTransport.ts` and
 * decodes with fail-closed round-trip verification before trusting the
 * value (a malformed/truncated header must reject the write, never decode
 * into a silently-wrong reason).
 *
 * Base64 was chosen over RFC 5987 percent-encoding (the header's other
 * documented option) because it needs no reserved-character table and no
 * delimiter parsing — every byte maps to output deterministically, which
 * keeps both sides of this audit-evidence path trivial to verify.
 */
export function encodeImpersonationReason(reason: string): string {
  const bytes = new TextEncoder().encode(reason);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/**
 * Test/debug-only mirror of svc's decode, so web-side tests can assert
 * byte-exact round-trips without depending on the svc package. NOT used by
 * any production code path — the web client only ever encodes.
 */
export function decodeImpersonationReasonForTests(encoded: string): string {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}
