/**
 * https-only guard for server-supplied artifact signed URLs before they are
 * handed to `window.open` / `fetch`. Signed S3 URLs are always https; anything
 * else (http downgrade, javascript:/data: smuggling, a malformed URL) must be
 * refused so a tampered/mis-minted URL cannot yield a one-click navigation to
 * an attacker scheme.
 *
 * Audit ref: 2026-05-28-web-findings.md HIGH-1.
 */
export function isSafeSignedUrl(url: string): boolean {
  if (typeof url !== 'string' || url.length === 0) return false;
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Scheme allowlist for the server-supplied connector `helpUrl`. Unlike a signed
 * download URL, a help link may legitimately be https, http, or a same-origin
 * path (e.g. "/manual.html#section"); it must still reject javascript:, data:,
 * protocol-relative ("//evil.com"), and anything the URL parser cannot resolve.
 *
 * Audit ref: 2026-05-21 web-Vuln-3 (moved here from CredentialModal in W18).
 */
export function isSafeHelpUrl(url: string): boolean {
  if (typeof url !== 'string' || url.length === 0) return false;
  // Path-relative URLs (e.g. "/manual.html#x") are same-origin and safe.
  if (url.startsWith('/') && !url.startsWith('//')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
