/**
 * https-only guard for server-supplied artifact signed URLs before they are
 * handed to `window.open` / `fetch`. Signed S3 URLs are always https; anything
 * else (http downgrade, javascript:/data: smuggling, a malformed URL) must be
 * refused so a tampered/mis-minted URL cannot yield a one-click navigation to
 * an attacker scheme.
 *
 * Not limited to certain hosts: an organization can keep its artifacts in any storage that speaks
 * S3 (Cloudflare R2, MinIO), and only svc knows which. svc signs only for the storage of the
 * connector, or for AWS (web-022-01).
 *
 * Audit ref: 2026-05-28-web-findings.md HIGH-1.
 */
export function isSafeSignedUrl(url: string): boolean {
  if (typeof url !== 'string' || url.length === 0) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  // An address with a name in front of the host is meant to be misread.
  return parsed.protocol === 'https:' && parsed.username === '' && parsed.password === '';
}

/**
 * True when `url` is a same-origin, path-relative redirect/link target.
 *
 * A hand-rolled character blocklist is NOT sufficient here — the WHATWG URL
 * parser normalizes input in ways that are easy to under-enumerate. Two
 * confirmed cases (verified against Node's spec-compliant URL, which browsers
 * match): `\` is treated as `/` for special schemes, so "/\evil.com" becomes
 * protocol-relative "//evil.com"; separately (and BEFORE that step), ASCII
 * tab/CR/LF are stripped unconditionally, so "/\t/evil.com" also becomes
 * "//evil.com" despite containing no backslash at all. Both resolve
 * cross-origin to https://evil.com/ even though the raw string naively
 * "starts with / and not //". Rather than keep discovering and patching one
 * normalization quirk at a time, this delegates to the actual URL parser
 * (the same one a browser uses) and asserts the RESULT is same-origin — that
 * is authoritative over every current and future parser normalization,
 * because it doesn't try to predict the parser, it just asks it.
 *
 * The `startsWith('/')` / `!startsWith('//')` checks are kept as a cheap
 * shape guard (readability + preserves "must look like an app-relative path"
 * intent, rejecting bare-authority strings like "evil.com" that `new URL`
 * would otherwise resolve same-origin as a relative path segment) — the
 * origin-resolution check below is what actually decides safety.
 *
 * Shared by isSafeHelpUrl's path-relative branch and LoginPage's post-login
 * redirect sanitizer — the two sites that independently carried this bug
 * class (WEB-SEC-006).
 */
export function isSafePathRedirect(url: string): boolean {
  if (typeof url !== 'string' || url.length === 0) return false;
  if (!url.startsWith('/') || url.startsWith('//')) return false;
  try {
    const resolved = new URL(url, window.location.origin);
    return resolved.origin === window.location.origin;
  } catch {
    return false;
  }
}

/**
 * Scheme allowlist for the server-supplied connector `helpUrl`. Unlike a signed
 * download URL, a help link may legitimately be https, http, or a same-origin
 * path (e.g. "/manual.html#section"); it must still reject javascript:, data:,
 * protocol-relative ("//evil.com"), a backslash-smuggled cross-origin path
 * (WEB-SEC-006), and anything the URL parser cannot resolve.
 *
 * Audit ref: 2026-05-21 web-Vuln-3 (moved here from CredentialModal in W18).
 */
export function isSafeHelpUrl(url: string): boolean {
  if (typeof url !== 'string' || url.length === 0) return false;
  if (isSafePathRedirect(url)) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const DANGEROUS_REDIRECT_SCHEMES = new Set(['javascript:', 'data:', 'vbscript:', 'blob:', 'file:', 'about:']);
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Guard for server-returned OAuth redirect URIs (e.g. MCP / native clients).
 * Explicitly blocks executable/dangerous schemes and only permits https:,
 * loopback http:, or well-formed custom native app schemes (never bare http).
 */
export function isSafeOAuthRedirectUri(url: string): boolean {
  if (typeof url !== 'string' || url.length === 0) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  const proto = parsed.protocol.toLowerCase();
  if (DANGEROUS_REDIRECT_SCHEMES.has(proto)) return false;
  if (proto === 'https:') return parsed.username === '' && parsed.password === '';
  if (proto === 'http:') return LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase()) && parsed.username === '' && parsed.password === '';
  return /^[a-z][a-z0-9+.-]*:$/.test(proto);
}

/**
 * Host-allowlisted signed/hosted URL check (e.g. Stripe Checkout/Portal/Invoices).
 */
export function isSafeHostedUrl(url: string, allowedHostSuffixes: ReadonlyArray<string>): boolean {
  if (!isSafeSignedUrl(url)) return false;
  const host = new URL(url).hostname.toLowerCase();
  return allowedHostSuffixes.some((suffix) => {
    const s = suffix.toLowerCase();
    return host === s || host.endsWith(`.${s}`);
  });
}
