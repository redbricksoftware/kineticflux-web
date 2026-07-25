/**
 * Host allowlist (WEB-SEC-024) for artifact/step-trace signed URLs — svc's
 * artifact store is AWS S3 (see svc's s3-artifact-store.service.ts, which
 * builds signed URLs via the AWS SDK S3 client), so every legitimate signed
 * URL resolves under the `amazonaws.com` domain family. Pass to
 * `isSafeSignedUrl` at every artifact/step-trace call site — an unwired
 * `allowedHostSuffixes` parameter is zero protection, so this constant exists
 * specifically to be reused rather than redeclared ad hoc per call site.
 */
export const ARTIFACT_SIGNED_URL_ALLOWED_HOST_SUFFIXES: readonly string[] = ['amazonaws.com'];

/**
 * https-only guard for server-supplied artifact signed URLs before they are
 * handed to `window.open` / `fetch`. Signed S3 URLs are always https; anything
 * else (http downgrade, javascript:/data: smuggling, a malformed URL) must be
 * refused so a tampered/mis-minted URL cannot yield a one-click navigation to
 * an attacker scheme.
 *
 * `allowedHostSuffixes` (WEB-SEC-024) is an optional host allowlist layered on
 * top of the scheme check: when given (non-empty), `url`'s hostname must
 * equal, or be a dot-anchored subdomain of, one of the listed suffixes —
 * matching is case-insensitive and never a raw substring match (so
 * "notamazonaws.com" does not match suffix "amazonaws.com"). Pass it wherever
 * the expected signed-URL origin is known (e.g. the S3 artifact store — see
 * svc's s3-artifact-store.service.ts); omit it (default: unrestricted host,
 * unchanged prior behavior) for a caller that must legitimately accept an
 * arbitrary https host, such as an OAuth authorizeUrl — that case is bound by
 * a separate postMessage-origin check instead (see useOauthPopup.ts).
 *
 * Audit ref: 2026-05-28-web-findings.md HIGH-1.
 */
export function isSafeSignedUrl(url: string, allowedHostSuffixes?: readonly string[]): boolean {
  if (typeof url !== 'string' || url.length === 0) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (!allowedHostSuffixes || allowedHostSuffixes.length === 0) return true;
  const host = parsed.hostname.toLowerCase();
  return allowedHostSuffixes.some((suffix) => {
    const s = suffix.toLowerCase();
    return host === s || host.endsWith(`.${s}`);
  });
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
