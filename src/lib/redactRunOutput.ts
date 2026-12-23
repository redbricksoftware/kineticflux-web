/**
 * Client-side defense-in-depth redaction for RunInspect payloads — vertex
 * input/output and step-trace tool-use/tool-result blocks (WEB-SEC-005 +
 * WEB-SEC-019).
 *
 * svc is the AUTHORITATIVE redactor for this data; mirroring that same
 * redaction onto vertex I/O + step-trace payloads is a server-side fix
 * tracked separately (the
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
 *    reused from `looksLikeSecretValue.ts`'s identical DiD heuristic). For step-trace
 *    tool-use/tool-result blocks: the keys are vendor- or LLM-controlled,
 *    not ours to name, so key-based alone isn't enough there — WEB-SEC-019.
 */
import { redactCredentials, isPlainObject } from '@/lib/redactCredentials';
import { looksLikeSecretValue } from '@/lib/looksLikeSecretValue';
import { redactMarkedSecrets } from '@/lib/redactMarkedSecrets';

const REDACTED = '[redacted]';

/**
 * Fixed-length pure-hex token classes that are NOT secrets in run-trace
 * content — dashless UUID (32), git/SHA-1 (40), SHA-256/Docker digest (64).
 * Mirrors `looksLikeSecretValue.ts`'s own CANONICAL_UUID exemption but is a LOCAL
 * exemption scoped to this module only: `looksLikeSecretValue.ts` is shared with the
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
  if (typeof value === 'string') return looksLikeSecretValueLocal(value) ? REDACTED : redactMarkedSecrets(value);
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

// Mirrors looksLikeSecretValue.ts's SECRET_VALUE_PATTERNS vendor-prefix list, but
// UNANCHORED (no ^...$) and global, so each can be substring-matched
// anywhere inside a larger string — e.g. an API key embedded in a URL query
// string ("...?api_key=sk-ant-..."), which an anchored whole-token match
// would miss entirely since the token boundary there is punctuation, not
// whitespace. Kept in lockstep by hand (looksLikeSecretValue.ts is shared with other
// callers and is not touched here); duplication mirrors that file's own
// documented rationale for hand-syncing against svc's detector.
const SECRET_SUBSTRING_PATTERNS: RegExp[] = [
  /sk_(test|live)_[A-Za-z0-9]{16,}/g,
  /pk_(test|live)_[A-Za-z0-9]{16,}/g,
  // A word after it ("Bearer authentication") is not a token: that has a digit, or is long (web-054-02).
  /Bearer\s+(?=\S*\d|\S{20})\S{8,}/gi,
  // A JWT begins with `{"` in base64. Without that, names with dots and hosts look the same (web-054-02).
  /(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{5,}(?:\.[A-Za-z0-9_-]{8,}){2,}/g,
  /xox[baprs]-[A-Za-z0-9-]{10,}/g,
  /ghp_[A-Za-z0-9]{36,}/g,
  /github_pat_[A-Za-z0-9_]{82}/g,
  /AKIA[A-Z0-9]{16}/g,
  /AIzaSy[A-Za-z0-9_-]{33}/g,
  /sk-ant-[A-Za-z0-9_-]{20,}/g,
  /sk-[A-Za-z0-9]{32,}/g,
  // OpenAI, by project, service account or administrator: these have "-" and "_" in them (web-920-03).
  /sk-(?:proj|svcacct|admin)-[A-Za-z0-9_-]{20,}/g,
];

// Boundary punctuation trimmed off a token before running the per-token
// entropy heuristic, so e.g. a trailing comma doesn't widen/narrow the
// charset check.
const LEADING_PUNCTUATION_RX = /^[.,;:!?'"()[\]{}]+/;
const TRAILING_PUNCTUATION_RX = /[.,;:!?'"()[\]{}]+$/;
// Also where a value begins in JSON or a URL, `"key":"…"` or `?key=…&`: with those signs in it the
// token is not looked at (web-920-03). No "=" or "/", which base64 has.
const TOKEN_SPLIT_RX = /([\s"'`“”‘’«»<>()[\]{},;:|&?\\]+)/;

// --- Identifier/prose exemption (W4.4 review #33) ----------------------------
// `looksLikeSecretValue`'s prefix-less fallback flags ANY 32+ char token in the
// `[A-Za-z0-9+/=_\-~]` charset with Shannon entropy >= 3.5. Over a 32+ char
// string entropy is dominated by how many DISTINCT characters appear, so an
// English phrase or a long identifier scores as high as a random credential —
// `ThisIsAVeryLongCamelCaseIdentifierName` (H=4.20),
// `kineticflux-connector-salesforce-oauth2` (H=3.95) and a route containing two
// UUIDs all came out `[redacted]` in an agent's answer, the highest-value
// content on the Steps tab.
//
// So the freeform-prose path adds a structural counter-signal: decompose the
// token into word segments and exempt it when most of its alphanumeric mass is
// real words. Random base64/base64url/alnum credentials decompose into
// vowel-less fragments and score near zero; identifiers, error codes, paths and
// prose score 0.6+.
//
// Scoped to `redactRunText` ONLY. `redactToolPayload` keeps the strict
// predicate: its strings are vendor/LLM-controlled structured VALUES rather
// than prose, so the leak risk there outweighs the readability gain.
const CANONICAL_UUID_G = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const ALL_CAPS_SEGMENT_RX = /^[A-Z]+$/;
const WORD_SEGMENT_RX = /^[A-Z]?[a-z]+$/;
const VOWELS_G = /[aeiou]/g;
const MIN_WORD_SEGMENT_LENGTH = 3;
// English vowel density is ~0.38; random letters ~0.19. Only ALL-CAPS segments
// need the ratio test — a base64 uppercase run and a SCREAMING_SNAKE error code
// are otherwise indistinguishable by shape.
const ALL_CAPS_MIN_VOWEL_RATIO = 0.3;
const WORD_COVERAGE_THRESHOLD = 0.6;

/** Splits a token into alphanumeric segments across camelCase, separators and
 *  letter↔digit boundaries. */
function toSegments(value: string): string[] {
  return value
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([A-Za-z])([0-9])/g, '$1 $2')
    .replace(/([0-9])([A-Za-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter((segment) => segment.length > 0);
}

function isWordSegment(segment: string): boolean {
  if (segment.length < MIN_WORD_SEGMENT_LENGTH) return false;
  const vowels = segment.toLowerCase().match(VOWELS_G)?.length ?? 0;
  if (vowels === 0) return false;
  if (ALL_CAPS_SEGMENT_RX.test(segment)) return vowels / segment.length >= ALL_CAPS_MIN_VOWEL_RATIO;
  return WORD_SEGMENT_RX.test(segment);
}

function looksLikeIdentifierOrProse(trimmed: string): boolean {
  // Canonical UUIDs embedded in a route are org identifiers, never credentials
  // (scanFields exempts a BARE uuid the same way). Drop them so two UUIDs in a
  // path can't drag the word coverage below the threshold.
  const segments = toSegments(trimmed.replace(CANONICAL_UUID_G, ' '));
  const total = segments.reduce((sum, segment) => sum + segment.length, 0);
  if (total === 0) return true;
  const wordy = segments
    .filter(isWordSegment)
    .reduce((sum, segment) => sum + segment.length, 0);
  return wordy / total >= WORD_COVERAGE_THRESHOLD;
}

/**
 * The per-token predicate for the freeform-prose path: `looksLikeSecretValueLocal`
 * narrowed by the identifier/prose exemption above. A vendor-prefixed shape is
 * never exempt — `Bearer sometokenvaluethatlookswordy` decomposes into real
 * words, so the exemption would otherwise undo an unambiguous match.
 */
function looksLikeSecretValueInProse(trimmed: string): boolean {
  if (trimmed.length === 0) return false;
  if (!looksLikeSecretValueLocal(trimmed)) return false;
  const vendorPrefixed = SECRET_SUBSTRING_PATTERNS.some((rx) => {
    rx.lastIndex = 0; // the patterns carry /g, so .test() is stateful
    return rx.test(trimmed);
  });
  if (vendorPrefixed) return true;
  return !looksLikeIdentifierOrProse(trimmed);
}

/**
 * Best-effort defense-in-depth for freeform streamed text (an agent's
 * text-delta answer), after `redactMarkedSecrets`. Two passes:
 *  1. Vendor-prefixed patterns are substring-matched over the WHOLE text
 *     (not per-token), so a key embedded mid-string — e.g. inside a URL
 *     query param — still gets caught.
 *  2. The prefix-less high-entropy fallback still needs a bounded token to
 *     compute entropy over, so it runs per token (`TOKEN_SPLIT_RX`) on the
 *     already-substring-redacted text.
 *
 * KNOWN RESIDUALS (accepted, not fixed here):
 *  - A secret split across two separate SSE text-delta chunks (this renderer
 *    sees one block at a time) escapes both passes, since neither has the full
 *    string.
 *  - A prefix-less random credential that happens to contain a long real word
 *    (AWS's own `wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY` doc placeholder is
 *    the canonical example) scores as prose and escapes pass 2. Measured
 *    escape rate on genuinely random base64/base64url is ~0.1%.
 * Closing either is disproportionate for a DiD net; the authoritative fix is
 * svc-side W4.R (SEC-207/SEC-222), which redacts the whole step-trace text
 * server-side before it's ever chunked to the client.
 */
export function redactRunText(text: string): string {
  let substringRedacted = redactMarkedSecrets(text);
  for (const rx of SECRET_SUBSTRING_PATTERNS) {
    substringRedacted = substringRedacted.replace(rx, REDACTED);
  }

  return substringRedacted
    .split(TOKEN_SPLIT_RX)
    .map((token) => {
      const leading = LEADING_PUNCTUATION_RX.exec(token)?.[0] ?? '';
      const trailing = TRAILING_PUNCTUATION_RX.exec(token)?.[0] ?? '';
      // A token made ENTIRELY of punctuation matches both, which would slice
      // to a negative length — treat it as having no core.
      if (leading.length + trailing.length >= token.length) return token;
      const trimmed = token.slice(leading.length, token.length - trailing.length);
      if (!looksLikeSecretValueInProse(trimmed)) return token;
      // Put back the punctuation pass 2 stripped — only the token itself is
      // secret-shaped, the surrounding sentence structure is not.
      return `${leading}${REDACTED}${trailing}`;
    })
    .join('');
}
