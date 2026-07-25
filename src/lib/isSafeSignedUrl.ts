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
 * True when `url` is a same-origin, path-relative redirect/link target:
 * starts with a single `/` (not `//`, which the browser resolves as
 * protocol-relative to whatever host follows) and contains no backslash
 * anywhere. The WHATWG URL parser treats `\` as `/` for special schemes, so a
 * browser resolving an href/navigation target like "/\evil.com" against the
 * current page (base=document) normalizes it to "//evil.com" — protocol-
 * relative — which then resolves cross-origin to https://evil.com/, even
 * though the raw string naively "starts with / and not //". Rejecting any
 * backslash (not just a leading one) closes the same normalization for a
 * backslash appearing later in the path.
 *
 * Shared by isSafeHelpUrl's path-relative branch and LoginPage's post-login
 * redirect sanitizer — the two sites that independently carried this bug
 * class (WEB-SEC-006).
 */
export function isSafePathRedirect(url: string): boolean {
  return typeof url === 'string' && url.startsWith('/') && !url.startsWith('//') && !url.includes('\\');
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
