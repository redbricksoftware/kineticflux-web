import { parseTemplate } from '@kineticflux/shared-dto/template-expressions/parser';
import type { FilterCall, PathStep } from '@kineticflux/shared-dto/template-expressions/grammar';

export type DecodedSegment =
  | { kind: 'text'; text: string }
  | { kind: 'chip'; nodeId: string; nodeName: string; path: string; defaultValue?: string; dateArgs?: readonly string[] };

export function formatPathSteps(steps: readonly PathStep[]): string {
  return steps
    .map((s, i) => (s.kind === 'prop' ? (i === 0 ? s.name : '.' + s.name) : `[${s.index}]`))
    .join('');
}

export function decodeTemplate(
  literal: string,
  nodeDisplayName: (nodeId: string) => string,
): DecodedSegment[] {
  const parsed = parseTemplate(literal);
  if (!parsed.ok) return [{ kind: 'text', text: literal }]; // silent mid-typing tolerance
  return parsed.segments.map((seg) => {
    if (seg.kind === 'literal') return { kind: 'text' as const, text: seg.text };
    const defaultFilter = seg.filters.find(
      (f): f is Extract<FilterCall, { name: 'default' }> => f.name === 'default',
    );
    const dateFilter = seg.filters.find(
      (f): f is Extract<FilterCall, { name: 'date' }> => f.name === 'date',
    );
    return {
      kind: 'chip' as const,
      nodeId: seg.nodeId,
      nodeName: nodeDisplayName(seg.nodeId),
      path: formatPathSteps(seg.path),
      defaultValue: defaultFilter?.arg,
      dateArgs: dateFilter?.args,
    };
  });
}
