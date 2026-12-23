// --- Content heuristic (WEB-SEC-005) ------------------------------------------
// A raw credential pasted into a plain-text field (e.g. a token embedded in a URL
// or an Authorization value) is not caught by the type check above, so the
// template would retain it verbatim despite the "credentials stripped" promise —
// and PLATFORM-scope templates are cross-org visible. Flag values that look like
// secrets so they are blanked by default. Mirrors svc's secret-pattern-detector;
// web cannot import svc/runner code, so the shape list is duplicated here.
const SECRET_VALUE_PATTERNS: RegExp[] = [
  /^sk_(test|live)_[A-Za-z0-9]{16,}$/, // Stripe secret key
  /^pk_(test|live)_[A-Za-z0-9]{16,}$/, // Stripe publishable key (still secret-shaped)
  /^Bearer\s+\S{8,}$/i, // Bearer token
  /^[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}$/, // JWT (three-part)
  /^xox[baprs]-[A-Za-z0-9-]{10,}$/, // Slack
  /^ghp_[A-Za-z0-9]{36,}$/, // GitHub PAT
  /^github_pat_[A-Za-z0-9_]{82}$/,
  /^AKIA[A-Z0-9]{16}$/, // AWS access key id
  /^AIzaSy[A-Za-z0-9_-]{33}$/, // Google API key
  /^sk-ant-[A-Za-z0-9_-]{20,}$/, // Anthropic
  /^sk-[A-Za-z0-9]{32,}$/, // OpenAI (legacy + sk-proj-*)
];
// A canonical UUID is an org-owned identifier, never a credential — exempt it
// before the entropy check so flowId/connectionId-style values are not flagged.
const CANONICAL_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENTROPY_MIN_LENGTH = 32;
const ENTROPY_THRESHOLD = 3.5;
const ENTROPY_CHARSET_RX = /^[A-Za-z0-9+/=_\-~]+$/;

function shannonEntropy(s: string): number {
  const freq = new Map<string, number>();
  for (const c of s) freq.set(c, (freq.get(c) ?? 0) + 1);
  let h = 0;
  for (const count of freq.values()) {
    const p = count / s.length;
    h -= p * Math.log2(p);
  }
  return h;
}

/**
 * True when a string value looks like a raw credential even though its field is
 * not typed as a secret. Vendor-prefix patterns first, then a high-entropy
 * fallback (32+ chars, narrow charset, > 3.5 bits/char) for prefix-less secrets.
 * Canonical UUIDs are exempt (org identifiers, not secrets).
 */
export function looksLikeSecretValue(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length === 0) return false;
  if (CANONICAL_UUID.test(trimmed)) return false;
  if (SECRET_VALUE_PATTERNS.some((rx) => rx.test(trimmed))) return true;
  return trimmed.length >= ENTROPY_MIN_LENGTH && ENTROPY_CHARSET_RX.test(trimmed) && shannonEntropy(trimmed) >= ENTROPY_THRESHOLD;
}
