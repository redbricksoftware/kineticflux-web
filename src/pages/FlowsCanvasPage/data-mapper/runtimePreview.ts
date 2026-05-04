import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/data-mapper-config.dto';
import type { TransformStepDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/transform-step.dto';
import { applyBuiltinInBrowser } from './transforms/applyBuiltinInBrowser';

export interface PreviewResult {
  output: unknown;
  /** Per-mapping diagnostic. Useful for the editor to show inline error states. */
  diagnostics: Array<{ mappingId: string; level: 'info' | 'warn' | 'error'; message: string }>;
}

export function previewMapping(record: unknown, config: DataMapperConfigDTO): PreviewResult {
  const diagnostics: PreviewResult['diagnostics'] = [];
  if (record === undefined || record === null) {
    return { output: null, diagnostics };
  }
  const out: Record<string, unknown> = {};
  for (const m of config.mappings) {
    if (m.scope !== '$') continue;
    let v = readPath(record, m.sourcePath);
    try {
      v = runChainInBrowser(m.transforms, v, record, m.id, diagnostics);
      writePath(out, m.targetPath, v);
    } catch (err) {
      diagnostics.push({ mappingId: m.id, level: 'error', message: (err as Error).message });
    }
  }
  return {
    output: config.outputMode === 'wrapInArray' ? [out] : out,
    diagnostics,
  };
}

function runChainInBrowser(
  steps: TransformStepDTO[],
  initial: unknown,
  source: unknown,
  mappingId: string,
  diagnostics: PreviewResult['diagnostics'],
): unknown {
  void source;  // Phase 1: source is intentionally unused for JS evaluation; kept for forward-compat
  let v = initial;
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i]!;
    if (step.kind === 'builtin') {
      v = applyBuiltinInBrowser(step.op, v, step.args);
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

function readPath(value: unknown, path: string): unknown {
  if (path === '$') return value;
  const segs = path.replace(/^\$\.?/, '').split('.').filter(Boolean);
  let cur: unknown = value;
  for (const s of segs) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[s];
  }
  return cur;
}

function writePath(target: Record<string, unknown>, path: string, value: unknown): void {
  const segs = path.replace(/^\$\.?/, '').split('.').filter(Boolean);
  let cur: Record<string, unknown> = target;
  for (let i = 0; i < segs.length - 1; i++) {
    const s = segs[i]!;
    if (typeof cur[s] !== 'object' || cur[s] === null) cur[s] = {};
    cur = cur[s] as Record<string, unknown>;
  }
  cur[segs[segs.length - 1]!] = value;
}
