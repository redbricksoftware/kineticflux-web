import type { PathStep } from '@kineticflux/shared-dto/dist/template-expressions/grammar';
import { formatPathSteps } from '../templateHighlight';

/** Escape single quotes in the default filter arg. */
function escapeArg(s: string): string {
  return s.replace(/'/g, "\\'");
}

/**
 * Build a `{{nodeId.path | default('arg')}}` expression string from parts.
 * Returns empty string when selectedNodeId or selectedPath is empty.
 */
export function buildExpression(
  selectedNodeId: string | null,
  selectedPath: PathStep[],
  defaultValue: string,
): string {
  if (!selectedNodeId || selectedPath.length === 0) return '';
  const path = formatPathSteps(selectedPath);
  const base = `${selectedNodeId}.${path}`;
  const filter = defaultValue ? ` | default('${escapeArg(defaultValue)}')` : '';
  return `{{${base}${filter}}}`;
}
