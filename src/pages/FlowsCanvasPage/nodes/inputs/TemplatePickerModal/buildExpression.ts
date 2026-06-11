import type { PathStep } from '@kineticflux/shared-dto/template-expressions/grammar';
import { formatPathSteps } from '../templateHighlight';

/**
 * Escape a default-filter argument so it survives the shared-dto template
 * parser's readStringLiteral round-trip.
 *
 * The parser treats backslash as an escape introducer: `\n`→newline, `\t`→tab,
 * otherwise the next char literally (dropping the backslash).  We must therefore
 * escape backslashes BEFORE escaping single-quotes, otherwise `a\b` would be
 * emitted as `a\b` (parsed back as `ab`), and a trailing `\` would be emitted as
 * `\` followed by the closing `'`, making the string literal unclosed.
 *
 * Correct order: escape `\` → `\\`, then escape `'` → `\'`.  (web-25-F1)
 */
function escapeArg(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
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
