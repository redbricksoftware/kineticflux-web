/**
 * Pure, non-mutating scanner. Walks a flow's nodes and identifies every
 * template field that has a non-empty value.
 *
 * Fields with secret characteristics are classified as SECRET_LOCKED (always
 * blanked). All other non-empty fields are OPTIONAL (user may choose to keep
 * or blank).
 *
 * A field is considered secret if ANY of:
 *   - _input_type ∈ {SecretStrInput, TextFileSecretInput, MultilineSecretInput}
 *   - password === true
 *   - value is a string starting with "__secretref_"
 */

export type FieldKind = 'SECRET_LOCKED' | 'OPTIONAL';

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
      rows.push({
        nodeId: node.id,
        fieldName,
        componentDisplayName,
        fieldDisplayName: (f.display_name as string) ?? fieldName,
        kind: secret ? 'SECRET_LOCKED' : 'OPTIONAL',
        currentValue: redactForDisplay(f.value, secret),
      });
    }
  }
  return rows;
}
