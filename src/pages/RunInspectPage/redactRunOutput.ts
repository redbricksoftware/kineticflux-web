/**
 * Client-side defense-in-depth redaction for RunInspect payloads — vertex
 * input/output and step-trace tool-use/tool-result blocks (WEB-SEC-005 +
 * WEB-SEC-019).
 *
 * svc is the AUTHORITATIVE redactor for this data — it already redacts error
 * stacks (`error.redactedStack`); mirroring that same redaction onto vertex
 * I/O + step-trace payloads is a server-side fix tracked separately (the
 * WEB-SEC-005/019 svc cross-package flag). This module is a best-effort
 * belt-and-suspenders net for the case svc's redaction ever regresses, or a
 * connector/tool leaks a secret into its output: FLOW_READ is org-wide (not
 * run-owner-scoped), so any org member holding it would otherwise see
 * whatever svc emitted verbatim.
 *
 * Combines two signals already used elsewhere in this codebase for the
 * identical defense-in-depth purpose:
 *  - key-based (`redactCredentials`) — a value stored under a key like
 *    `apiKey` / `token` / `authorization`.
 *  - value-based (`looksLikeSecretValue`) — a value that LOOKS like a raw
 *    credential even under an innocuous key name. Tool-output/tool-input
 *    keys are vendor- or LLM-controlled, not ours to name, so the key-based
 *    pass alone isn't enough here (unlike our own component field names).
 */
import { redactCredentials } from '@/lib/redactCredentials';
import { looksLikeSecretValue } from '@/modals/shared/scanFields';

const REDACTED = '[redacted]';

/** Returns true for plain object literals (not class instances, not null). */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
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
  if (typeof value === 'string' && looksLikeSecretValue(value)) return REDACTED;
  return value;
}

/**
 * Recursively redacts a JSON-like payload before display: a key-based pass
 * (delegates entirely to the shared `redactCredentials`) followed by a
 * value-shape pass that catches secret-shaped strings sitting under a
 * non-suspicious key. Apply to both the rendered text AND any "copy" action
 * on the same payload — copying must not bypass what the DOM shows redacted.
 */
export function redactRunPayload(value: unknown): unknown {
  return redactSecretShapedValues(redactCredentials(value));
}

// Boundary punctuation trimmed off a token before testing it against the
// value-shape heuristic, so e.g. "token: sk-ant-...," or a quoted
// "sk-ant-..." still matches (the heuristic's patterns are anchored ^...$).
const EDGE_PUNCTUATION_RX = /^[.,;:!?'"()[\]{}]+|[.,;:!?'"()[\]{}]+$/g;
const WHITESPACE_SPLIT_RX = /(\s+)/;

/**
 * Best-effort defense-in-depth for freeform streamed text (an agent's
 * text-delta answer) — tokenizes on whitespace and masks any token that
 * looks like a raw credential. There is no key/value structure to inspect
 * here, so this leans on the value heuristic alone; a matched token
 * (including its trimmed edge punctuation) is replaced wholesale.
 */
export function redactRunText(text: string): string {
  return text
    .split(WHITESPACE_SPLIT_RX)
    .map((token) => {
      const trimmed = token.replace(EDGE_PUNCTUATION_RX, '');
      return trimmed.length > 0 && looksLikeSecretValue(trimmed) ? REDACTED : token;
    })
    .join('');
}
