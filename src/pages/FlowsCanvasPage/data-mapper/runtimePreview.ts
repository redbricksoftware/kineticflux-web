import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';
import type { DynamicFieldDTO } from '@kineticflux/shared-dto/components/data-mapper/dynamic-field.dto';
import type { TransformStepDTO } from '@kineticflux/shared-dto/components/data-mapper/transform-step.dto';
import { jsonPathRead, jsonPathWrite } from './jsonPath';
import { applyBuiltinInBrowser } from './transforms/applyBuiltinInBrowser';
import { RegexPending, type RegexReplace } from './transforms/regexInWorker';

export interface PreviewResult {
  output: unknown;
  /** Per-mapping diagnostic. Useful for the editor to show inline error states. */
  diagnostics: Array<{ mappingId: string; level: 'info' | 'warn' | 'error'; message: string }>;
}

export function previewMapping(
  record: unknown,
  config: Pick<DataMapperConfigDTO, 'mappings' | 'outputMode' | 'dynamicFields'>,
  regexReplace: RegexReplace,
): PreviewResult {
  const diagnostics: PreviewResult['diagnostics'] = [];
  if (record === undefined || record === null) {
    return { output: null, diagnostics };
  }
  const out: Record<string, unknown> = {};
  const dynamic = previewDynamicFields(record, config.dynamicFields);
  for (const m of config.mappings) {
    if (m.scope !== '$') continue;
    const field = /^\$\.\$dynamic\.([^.[]+)$/.exec(m.sourcePath)?.[1];
    if (field !== undefined && dynamic.has(field) && dynamic.get(field) === undefined) {
      diagnostics.push({ mappingId: m.id, level: 'info', message: `${field}: preview not available in editor — filled in at execution time` });
      continue;
    }
    try {
      let v = field === undefined ? jsonPathRead(record, m.sourcePath) : dynamic.get(field);
      if (v instanceof Error) throw v;
      v = runChainInBrowser(m.transforms, v, record, m.id, diagnostics, regexReplace);
      jsonPathWrite(out, m.targetPath, v);
    } catch (err) {
      if (err instanceof RegexPending) continue; // the preview is worked out again when the result is there
      diagnostics.push({ mappingId: m.id, level: 'error', message: (err as Error).message });
    }
  }
  return {
    output: config.outputMode === 'wrapInArray' ? [out] : out,
    diagnostics,
  };
}

/** As the runner's evaluateTemplate. Undefined for what only a run can tell: JavaScript, AI, and templates that use them. An Error for what fails in a run. */
function previewDynamicFields(record: unknown, fields: DynamicFieldDTO[]): Map<string, string | Error | undefined> {
  const byName = new Map(fields.filter((f) => f.scope === '$').map((f) => [f.name, f]));
  const values = new Map<string, string | Error | undefined>();
  const evaluate = (field: DynamicFieldDTO): string | Error | undefined => {
    if (values.has(field.name)) return values.get(field.name);
    values.set(field.name, field.kind === 'template' ? '' : undefined); // '' for a field that uses itself
    if (field.kind !== 'template') return undefined;
    let text: string | Error | undefined = '';
    for (const token of field.template?.tokens ?? []) {
      let part: string | Error | undefined;
      if (token.kind === 'literal') part = token.value;
      else if (token.path.startsWith('$dynamic.')) {
        const used = byName.get(token.path.slice('$dynamic.'.length).split('.')[0]!);
        part = used ? evaluate(used) : '';
      } else part = textAt(record, token.path);
      if (part instanceof Error) text = part;
      else if (!(text instanceof Error)) text = part === undefined || text === undefined ? undefined : text + part;
    }
    values.set(field.name, text);
    return text;
  };
  for (const field of byName.values()) evaluate(field);
  return values;
}

function runChainInBrowser(
  steps: TransformStepDTO[],
  initial: unknown,
  source: unknown,
  mappingId: string,
  diagnostics: PreviewResult['diagnostics'],
  regexReplace: RegexReplace,
): unknown {
  void source;  // Phase 1: source is intentionally unused for JS evaluation; kept for forward-compat
  let v = initial;
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i]!;
    if (step.kind === 'builtin') {
      v = applyBuiltinInBrowser(step.op, v, step.args, regexReplace);
    } else if (step.kind === 'js') {
      diagnostics.push({
        mappingId,
        level: 'info',
        message: `Step ${i + 1} (JS): preview not available in editor — runs at execution time`,
      });
      return undefined;  // stop the chain; the field is unset in preview
    }
  }
  return v;
}

function textAt(record: unknown, path: string): string | Error {
  try {
    const value = jsonPathRead(record, path) ?? '';
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
  } catch (err) {
    return err as Error;
  }
}
