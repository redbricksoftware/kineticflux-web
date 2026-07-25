/**
 * Client-side defense-in-depth redaction for RunInspect payloads — vertex
 * input/output and step-trace tool-use/tool-result blocks (WEB-SEC-005 +
 * WEB-SEC-019).
 *
 * svc is the AUTHORITATIVE redactor for this data — it already redacts error
 * stacks (`error.redactedStack`); mirroring that same redaction onto vertex
 * I/O + step-trace payloads is a server-side fix tracked separately (the
 * WEB-SEC-005/019 svc cross-package flag, W4.R). This module is a
 * best-effort belt-and-suspenders net for the case svc's redaction ever
 * regresses, or a connector/tool leaks a secret into its output: FLOW_READ
 * is org-wide (not run-owner-scoped), so any org member holding it would
 * otherwise see whatever svc emitted verbatim.
 *
 * Two DIFFERENT redaction strengths for two DIFFERENT key-trust levels:
 *  - `redactRunPayload` — key-based only (`redactCredentials`). For vertex
 *    input/output: the keys are OUR OWN component field names (author-
 *    controlled, nameable), so a value-shape scan on top just produces
 *    false positives on ordinary high-entropy config (hashes, digests,
 *    tokens/ids) with no corresponding gain — WEB-SEC-005 review.
 *  - `redactToolPayload` — key-based AND value-shape (`looksLikeSecretValue`,
 *    reused from `scanFields.ts`'s identical DiD heuristic). For step-trace
 *    tool-use/tool-result blocks: the keys are vendor- or LLM-controlled,
 *    not ours to name, so key-based alone isn't enough there — WEB-SEC-019.
 */
import { redactCredentials, isPlainObject } from '@/lib/redactCredentials';
import { looksLikeSecretValue } from '@/modals/shared/scanFields';

const REDACTED = '[redacted]';

/**
 * Fixed-length pure-hex token classes that are NOT secrets in run-trace
 * content — dashless UUID (32), git/SHA-1 (40), SHA-256/Docker digest (64).
 * Mirrors `scanFields.ts`'s own CANONICAL_UUID exemption but is a LOCAL
 * exemption scoped to this module only: `scanFields.ts` is shared with the
 * template-blanking review UI, which must keep flagging these as
 * SECRET_SUSPECTED (a config field holding a bare high-entropy hex blob is
 * exactly the class that scanner exists to catch), so that file is not
 * touched here.
 */
const HEX_TOKEN_EXEMPT_LENGTHS = new Set([32, 40, 64]);
const PURE_HEX_RX = /^[0-9a-f]+$/i;

function isExemptHexToken(trimmed: string): boolean {
  return HEX_TOKEN_EXEMPT_LENGTHS.has(trimmed.length) && PURE_HEX_RX.test(trimmed);
}

/** `looksLikeSecretValue`, with the local hex-digest-class exemption applied
 *  first. Used everywhere this module does value-shape scanning. */
function looksLikeSecretValueLocal(trimmed: string): boolean {
  if (isExemptHexToken(trimmed)) return false;
  return looksLikeSecretValue(trimmed);
}

/**
 * Recursively redacts a JSON-like payload before display: key-based only,
 * delegating entirely to the shared `redactCredentials`. Apply to both the
 * rendered text AND any "copy" action on the same payload — copying must
 * not bypass what the DOM shows redacted.
 */
export function redactRunPayload(value: unknown): unknown {
  return redactCredentials(value);
}

function redactSecretShapedValues(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSecretShapedValues);
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      out[key] = redactSecretShapedValues(value[key]);
    }
    return out;
  }
  if (typeof value === 'string' && looksLikeSecretValueLocal(value)) return REDACTED;
  return value;
}

/**
 * Recursively redacts a JSON-like payload before display: a key-based pass
 * (delegates to the shared `redactCredentials`) followed by a value-shape
 * pass that catches secret-shaped strings sitting under a non-suspicious,
 * vendor/LLM-controlled key. Apply to both the rendered text AND any "copy"
 * action on the same payload.
 */
export function redactToolPayload(value: unknown): unknown {
  return redactSecretShapedValues(redactCredentials(value));
}

// Mirrors scanFields.ts's SECRET_VALUE_PATTERNS vendor-prefix list, but
// UNANCHORED (no ^...$) and global, so each can be substring-matched
// anywhere inside a larger string — e.g. an API key embedded in a URL query
// string ("...?api_key=sk-ant-..."), which an anchored whole-token match
// would miss entirely since the token boundary there is punctuation, not
// whitespace. Kept in lockstep by hand (scanFields.ts is shared with other
// callers and is not touched here); duplication mirrors that file's own
// documented rationale for hand-syncing against svc's detector.
const SECRET_SUBSTRING_PATTERNS: RegExp[] = [
  /sk_(test|live)_[A-Za-z0-9]{16,}/g,
  /pk_(test|live)_[A-Za-z0-9]{16,}/g,
  /Bearer\s+\S{8,}/gi,
  /[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g,
  /xox[baprs]-[A-Za-z0-9-]{10,}/g,
  /ghp_[A-Za-z0-9]{36,}/g,
  /github_pat_[A-Za-z0-9_]{82}/g,
  /AKIA[A-Z0-9]{16}/g,
  /AIzaSy[A-Za-z0-9_-]{33}/g,
  /sk-ant-[A-Za-z0-9_-]{20,}/g,
  /sk-[A-Za-z0-9]{32,}/g,
];

// Boundary punctuation trimmed off a token before running the per-token
// entropy heuristic, so e.g. a trailing comma doesn't widen/narrow the
// charset check.
const EDGE_PUNCTUATION_RX = /^[.,;:!?'"()[\]{}]+|[.,;:!?'"()[\]{}]+$/g;
const WHITESPACE_SPLIT_RX = /(\s+)/;

/**
 * Best-effort defense-in-depth for freeform streamed text (an agent's
 * text-delta answer). Two passes:
 *  1. Vendor-prefixed patterns are substring-matched over the WHOLE text
 *     (not per-token), so a key embedded mid-string — e.g. inside a URL
 *     query param — still gets caught.
 *  2. The prefix-less high-entropy fallback still needs a bounded token to
 *     compute entropy over, so it runs per-whitespace-token on the
 *     already-substring-redacted text.
 *
 * KNOWN RESIDUAL (accepted, not fixed here): a secret split across two
 * separate SSE text-delta chunks (this renderer sees one block at a time)
 * escapes both passes, since neither has the full string. Client-side
 * reassembly to close that gap is disproportionate for a DiD net; the
 * authoritative fix is svc-side W4.R (SEC-207/SEC-222), which redacts the
 * whole step-trace text server-side before it's ever chunked to the client.
 */
export function redactRunText(text: string): string {
  let substringRedacted = text;
  for (const rx of SECRET_SUBSTRING_PATTERNS) {
    substringRedacted = substringRedacted.replace(rx, REDACTED);
  }

  return substringRedacted
    .split(WHITESPACE_SPLIT_RX)
    .map((token) => {
      const trimmed = token.replace(EDGE_PUNCTUATION_RX, '');
      return trimmed.length > 0 && looksLikeSecretValueLocal(trimmed) ? REDACTED : token;
    })
    .join('');
}
