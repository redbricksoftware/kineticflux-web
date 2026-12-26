/**
 * Key-based credential redactor — mirrors the `@kineticflux/logger` redaction
 * contract (key-based + plain-object-only):
 *
 *  - Recursively scrubs values under keys that match SENSITIVE_KEY_PATTERN.
 *  - Class instances (non-plain objects) are NOT traversed — only plain objects
 *    and arrays are recursed into, so e.g. `Error`, `AxiosError`, or SDK client
 *    objects pass through untouched.
 *  - The message string is NOT scrubbed (per contract; message-string scrubbing
 *    is a content-aware problem outside this utility's scope).
 *  - This is defense-in-depth for structured payloads (raw/error bodies) stored
 *    in the client-side error console and rendered in toast summaries.
 *
 * Usage:
 *   const safe = redactCredentials(payload);   // unknown → unknown
 */

const SENSITIVE_KEY_PATTERN =
  /token|secret|password|apikey|api_key|authorization|credential|bearer/i;

const REDACTED = '[redacted]';

/**
 * Carve-out for benign LLM token-COUNT keys (W4.4 review #32).
 *
 * `SENSITIVE_KEY_PATTERN` matches SUBSTRINGS, so `/token/i` also swallows every
 * LLM usage counter an LLM component emits (`inputTokens`, `outputTokens`,
 * `cache_read_input_tokens`) and the declared `maxTokens` input — the run
 * inspector rendered them all as "[redacted]" and operators could not debug
 * cost or truncation.
 *
 * The carve-out is VOCABULARY-based rather than a fixed key list: the key is
 * split into words and exempted only when (a) one of those words is
 * `token`/`tokens`, (b) EVERY word comes from the counting vocabulary below,
 * and (c) at least one word is an actual quantifier. Any foreign word keeps the
 * key redacted — `accessToken`, `apiToken`, `tokenSecret`, `maxTokensSecret`
 * all still redact — so genuine credential keys are untouched, and bare
 * `token`/`tokens` (no quantifier) stays redacted too.
 */
const TOKEN_COUNT_QUANTIFIERS = new Set([
  'max', 'min', 'num', 'count', 'total', 'limit', 'budget', 'used', 'usage',
  'remaining', 'estimated', 'input', 'output', 'prompt', 'completion',
  'reasoning', 'thinking',
]);
/** Words that may accompany a quantifier without making the key a credential. */
const TOKEN_COUNT_MODIFIERS = new Set([
  'token', 'tokens', 'cache', 'cached', 'read', 'creation', 'write', 'billed',
  'per', 'second',
]);

/** Splits a key into lowercase words across camelCase, snake_case and kebab-case. */
export function splitKeyWords(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter((word) => word.length > 0 && !/^\d+$/.test(word))
    .map((word) => word.toLowerCase());
}

export function isTokenCountKey(key: string): boolean {
  const words = splitKeyWords(key);
  if (!words.some((word) => word === 'token' || word === 'tokens')) return false;
  if (!words.every((word) => TOKEN_COUNT_QUANTIFIERS.has(word) || TOKEN_COUNT_MODIFIERS.has(word))) {
    return false;
  }
  return words.some((word) => TOKEN_COUNT_QUANTIFIERS.has(word));
}

/** Words that make of a `…token` the place in a list to go on from: `nextPageToken`, `continuation-token`. */
const PAGE_TOKEN_WORDS = new Set(['page', 'next', 'continuation', 'cursor', 'pagination']);

/** A key whose last word is `token(s)`, but which holds no credential: a count, or the next page. */
export function isHarmlessTokenKey(key: string): boolean {
  return isTokenCountKey(key) || (/token$/i.test(key) && PAGE_TOKEN_WORDS.has(splitKeyWords(key).at(-2) ?? ''));
}

/** Returns true for plain object literals (not class instances, not null). */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

export function redactCredentials(value: unknown, seen: WeakSet<object> = new WeakSet()): unknown {
  if (Array.isArray(value)) {
    if (seen.has(value)) return '[Circular]';
    seen.add(value);
    try {
      return value.map((item) => redactCredentials(item, seen));
    } finally {
      seen.delete(value);
    }
  }
  if (isPlainObject(value)) {
    if (seen.has(value)) return '[Circular]';
    seen.add(value);
    try {
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(value)) {
        if (SENSITIVE_KEY_PATTERN.test(key) && !isHarmlessTokenKey(key)) {
          out[key] = REDACTED;
        } else {
          out[key] = redactCredentials(value[key], seen);
        }
      }
      return out;
    } finally {
      seen.delete(value);
    }
  }
  return value;
}
