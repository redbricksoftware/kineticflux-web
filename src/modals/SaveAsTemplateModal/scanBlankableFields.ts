/**
 * Pure, non-mutating scanner. Walks a flow's nodes and identifies every
 * template field that qualifies for credential blanking when the flow is
 * saved as a template.
 *
 * A field qualifies if ANY of:
 *   - _input_type ∈ {SecretStrInput, TextFileSecretInput, MultilineSecretInput}
 *   - password === true
 *   - value is a string starting with "__secretref_"
 *
 * NOTE: langflow's `auto_promote === true` rule is intentionally excluded —
 * that concept does not exist in our component contract.
 *
 * Returns metadata used by the Strip Panel to render the keep/blank UI;
 * the actual blanking happens server-side (TemplateService.applyBlanking).
 */

export interface BlankableFieldInfo {
  nodeId: string;
  fieldName: string;
  componentDisplayName: string;
  fieldDisplayName: string;
}

const SECRET_INPUT_TYPES = new Set([
  'SecretStrInput',
  'TextFileSecretInput',
  'MultilineSecretInput',
]);

const SECRET_REF_PREFIX = '__secretref_';

function fieldQualifies(field: unknown): boolean {
  if (!field || typeof field !== 'object') return false;
  const f = field as Record<string, unknown>;
  if (typeof f._input_type === 'string' && SECRET_INPUT_TYPES.has(f._input_type)) return true;
  if (f.password === true) return true;
  if (typeof f.value === 'string' && f.value.startsWith(SECRET_REF_PREFIX)) return true;
  return false;
}

export function scanBlankableFields(flowData: { nodes: unknown[] }): BlankableFieldInfo[] {
  const out: BlankableFieldInfo[] = [];
  const nodes = Array.isArray(flowData?.nodes) ? flowData.nodes : [];

  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    const n = node as Record<string, unknown>;
    const nodeId = n.id;
    if (typeof nodeId !== 'string' || !nodeId) continue;

    const data = n.data;
    if (!data || typeof data !== 'object') continue;
    const nodeInner = (data as Record<string, unknown>).node;
    if (!nodeInner || typeof nodeInner !== 'object') continue;

    const inner = nodeInner as Record<string, unknown>;
    const template = inner.template;
    if (!template || typeof template !== 'object') continue;

    for (const [fieldName, field] of Object.entries(template as Record<string, unknown>)) {
      if (!fieldQualifies(field)) continue;
      const f = field as Record<string, unknown>;
      out.push({
        nodeId,
        fieldName,
        componentDisplayName: typeof inner.display_name === 'string' ? inner.display_name : '',
        fieldDisplayName: typeof f.display_name === 'string' ? f.display_name : fieldName,
      });
    }
  }

  return out;
}
