/**
 * Pure, non-mutating scanner. Walks a flow's nodes and identifies every
 * template field that has a non-empty value.
 *
 * Fields are classified into three kinds:
 *   - SECRET_LOCKED — always blanked (type/name says it is a credential).
 *   - SECRET_SUSPECTED — a plain, non-secret-typed field whose VALUE looks like
 *     a raw credential (WEB-SEC-005 defense-in-depth). Blanked by default but
 *     the user may opt to keep it.
 *   - OPTIONAL — everything else with a value; kept by default, user may blank.
 *
 * A field is SECRET_LOCKED if ANY of:
 *   - _input_type ∈ {SecretStrInput, TextFileSecretInput, MultilineSecretInput}
 *   - password === true
 *   - value is a string starting with "__secretref_"
 */

export type FieldKind = 'SECRET_LOCKED' | 'SECRET_SUSPECTED' | 'OPTIONAL';

// --- Content heuristic (WEB-SEC-005) ------------------------------------------
// A raw credential pasted into a plain-text field (e.g. a token embedded in a URL
// or an Authorization value) is not caught by the type/name check above, so the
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
 * not typed/named as a secret. Vendor-prefix patterns first, then a high-entropy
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

export interface FieldRow {
  nodeId: string;
  fieldName: string;
  componentDisplayName: string;
  fieldDisplayName: string;
  kind: FieldKind;
  currentValue: string;
}

const SECRET_INPUT_TYPES = new Set([
  'SecretStrInput',
  'TextFileSecretInput',
  'MultilineSecretInput',
]);
const SECRET_REF_PREFIX = '__secretref_';

function isSecret(field: Record<string, unknown>): boolean {
  if (typeof field._input_type === 'string' && SECRET_INPUT_TYPES.has(field._input_type as string)) return true;
  if (field.password === true) return true;
  if (typeof field.value === 'string' && (field.value as string).startsWith(SECRET_REF_PREFIX)) return true;
  return false;
}

function hasValue(field: Record<string, unknown>): boolean {
  const v = field.value;
  if (v == null) return false;
  if (typeof v === 'string') return v.length > 0;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === 'object') return Object.keys(v as object).length > 0;
  return true;
}

function redactForDisplay(value: unknown, secret: boolean): string {
  if (secret) return '••••••••';
  const s = typeof value === 'string' ? value : JSON.stringify(value);
  return s.length > 80 ? s.slice(0, 80) + '…' : s;
}

export function scanFields(graph: { nodes: { id: string; data?: unknown }[] }): FieldRow[] {
  const rows: FieldRow[] = [];
  for (const node of graph.nodes) {
    const data = node.data as Record<string, unknown> | undefined;
    const inner = data?.['node'] as Record<string, unknown> | undefined;
    const tmpl = (inner?.['template'] as Record<string, Record<string, unknown>> | undefined) ?? {};
    const componentDisplayName = (inner?.['display_name'] as string | undefined) ?? node.id;
    for (const [fieldName, fieldRaw] of Object.entries(tmpl)) {
      const f = fieldRaw as Record<string, unknown>;
      if (!hasValue(f)) continue;
      const secret = isSecret(f);
      const suspected = !secret && typeof f.value === 'string' && looksLikeSecretValue(f.value);
      const kind: FieldKind = secret ? 'SECRET_LOCKED' : suspected ? 'SECRET_SUSPECTED' : 'OPTIONAL';
      rows.push({
        nodeId: node.id,
        fieldName,
        componentDisplayName,
        fieldDisplayName: (f.display_name as string) ?? fieldName,
        kind,
        // Mask suspected-secret values too, so a secret-shaped plaintext value is
        // not echoed in the review list.
        currentValue: redactForDisplay(f.value, secret || suspected),
      });
    }
  }
  return rows;
}
