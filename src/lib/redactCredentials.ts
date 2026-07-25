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

/** Returns true for plain object literals (not class instances, not null). */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

export function redactCredentials(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(redactCredentials);
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = REDACTED;
      } else {
        out[key] = redactCredentials(value[key]);
      }
    }
    return out;
  }
  return value;
}
