import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import {
  LOCKED_INPUT_TYPES,
  RESERVED_NODE_DATA_KEYS,
  VERTEX_SAMPLE_OUTPUTS_KEY,
  containsNestedSecret,
  scrubVertexSamplesForTemplate,
  type TemplateFieldKind,
} from '@kineticflux/shared-dto/templates/templateFieldClassification';
import { holdsHiddenValue } from '@/lib/hiddenBySvc';
import { holdsWrittenCredential } from '@kineticflux/shared-dto/templates/writtenCredential';

/**
 * Pure, non-mutating scanner. Walks a flow's nodes and identifies every
 * component field that has a non-empty value, so the "save as template" review
 * UI can show what will be stripped before publish.
 *
 * A component's saved field value lives FLAT at `node.data[fieldName]` — a
 * sibling of `componentId`. (The previous implementation read a phantom
 * `node.data.node.template` shape real graphs never have, so it returned ZERO
 * rows and the review UI was always empty — WEB-SEC-170.)
 *
 * The set of fields flagged here must equal the set svc blanks, or the review UI
 * shows something different from what actually ships. web cannot import svc
 * code, so the classification PRIMITIVES now come from shared-dto
 * (`templates/templateFieldClassification`) and both sides import the same
 * definitions — the hand-synced duplicate is gone (SVC-SEC-146 / WEB-SEC-170,
 * closed out by SVC-SEC-171/172).
 *
 * Fields are classified into four kinds:
 *   - SECRET_LOCKED — manifest input type ∈ {SECRET, SECRET_FILE,
 *     CONNECTOR_INSTANCE}. Always blanked (a bound secret field stores a bare
 *     secretRefId UUID that the value heuristic can't see; a connector-instance
 *     id is org-specific and useless cross-org). No opt-out.
 *   - SECRET_SUSPECTED — a non-secret-typed field that is named like a
 *     credential (runner-202-01), or whose value looks like a raw one, either directly or NESTED inside an object/array value
 *     (WEB-SEC-005 / WEB-SEC-171). Blanked by default; the user may untick to
 *     keep, but svc still strips it server-authoritatively.
 *   - CAPTURED_SAMPLE — `__sampleOutputs` holding samples captured from a real
 *     run. Those entries are always stripped (WEB-SEC-171 / SVC-SEC-171); the
 *     hand-authored ones ship unless the user blanks the field.
 *   - OPTIONAL — everything else with a value; kept by default, user may blank.
 */

export type FieldKind = TemplateFieldKind;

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

export interface FieldRow {
  nodeId: string;
  fieldName: string;
  componentDisplayName: string;
  fieldDisplayName: string;
  kind: FieldKind;
  currentValue: string;
  /** CAPTURED_SAMPLE rows only — how many sample entries ship vs. are stripped. */
  sampleCounts?: { retained: number; removed: number };
}

/** Classify a single flat field value. Identical predicate to svc's
 *  classifyTemplateField — the manifest input TYPE is the load-bearing gate. */
function classify(input: ComponentManifestDTO['inputs'][number] | undefined, fieldName: string, value: unknown): FieldKind {
  if (input && LOCKED_INPUT_TYPES.has(input.type)) return 'SECRET_LOCKED';
  // Who may not see a credential cannot choose to share it, and would not learn that it is one.
  if (holdsHiddenValue(value)) return 'SECRET_LOCKED';
  if (input && holdsWrittenCredential(fieldName, value)) return 'SECRET_SUSPECTED';
  // Sample data is scanned as sample data, never as a config value — a plain
  // secret scan would flag the whole key and hide the captured/authored split.
  if (fieldName === VERTEX_SAMPLE_OUTPUTS_KEY) {
    const { retained, changed } = scrubVertexSamplesForTemplate(value);
    if (retained.length > 0 && containsNestedSecret(retained, looksLikeSecretValue)) return 'SECRET_SUSPECTED';
    return changed ? 'CAPTURED_SAMPLE' : 'OPTIONAL';
  }
  // Recurses into object/array values (DATA, TABLE, DATA_MAPPER_CONFIG,
  // JSON_SCHEMA); for a plain string this is exactly `looksLikeSecretValue`.
  if (containsNestedSecret(value, looksLikeSecretValue)) return 'SECRET_SUSPECTED';
  return 'OPTIONAL';
}

/** A value counts as present (worth showing/blanking) when it is a non-empty
 *  string / array / object, or any non-null primitive. */
function hasValue(v: unknown): boolean {
  if (v == null) return false;
  if (typeof v === 'string') return v.length > 0;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === 'object') return Object.keys(v).length > 0;
  return true;
}

function sampleCountsFor(value: unknown): { retained: number; removed: number } {
  const { retained, removedCount } = scrubVertexSamplesForTemplate(value);
  return { retained: retained.length, removed: removedCount };
}

function redactForDisplay(value: unknown, mask: boolean): string {
  if (mask) return '••••••••';
  const s = typeof value === 'string' ? value : JSON.stringify(value);
  return s.length > 80 ? s.slice(0, 80) + '…' : s;
}

/**
 * @param graph         The flow graph (flat nodes: `data` carries `componentId`
 *                      plus each input value keyed by manifest input name).
 * @param manifestById  All component manifests keyed by componentId (from
 *                      `useManifests()`). Undefined/missing manifest → the type
 *                      gate can't fire, so only the value heuristic classifies
 *                      (fail-safe: secret-shaped strings still flagged).
 */
export function scanFields(graph: { nodes: { id: string; data?: unknown }[] }, manifestById: ReadonlyMap<string, ComponentManifestDTO>): FieldRow[] {
  const rows: FieldRow[] = [];
  for (const node of graph.nodes) {
    const data = (node.data ?? {}) as Record<string, unknown>;
    const componentId = typeof data.componentId === 'string' ? data.componentId : undefined;
    const manifest = componentId ? manifestById.get(componentId) : undefined;
    const componentDisplayName = manifest?.displayName ?? componentId ?? node.id;
    for (const [fieldName, value] of Object.entries(data)) {
      if (RESERVED_NODE_DATA_KEYS.has(fieldName)) continue;
      if (!hasValue(value)) continue;
      const input = manifest?.inputs.find((i) => i.name === fieldName);
      const kind = classify(input, fieldName, value);
      const isSampleKey = fieldName === VERTEX_SAMPLE_OUTPUTS_KEY;
      rows.push({
        nodeId: node.id,
        fieldName,
        componentDisplayName,
        fieldDisplayName: input?.displayName ?? fieldName,
        kind,
        // Mask locked + suspected values so a secret-shaped value (or a bound
        // secretRefId UUID) is never echoed raw in the review list. Sample
        // payloads are captured production data, so they are never echoed
        // either — the panel renders the counts below instead.
        currentValue: isSampleKey ? '' : redactForDisplay(value, kind === 'SECRET_LOCKED' || kind === 'SECRET_SUSPECTED'),
        ...(isSampleKey && kind === 'CAPTURED_SAMPLE' ? { sampleCounts: sampleCountsFor(value) } : {}),
      });
    }
  }
  return rows;
}
