import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';
import type { DynamicFieldDTO } from '@kineticflux/shared-dto/components/data-mapper/dynamic-field.dto';
import type { TransformStepDTO } from '@kineticflux/shared-dto/components/data-mapper/transform-step.dto';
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
    let v = field === undefined ? readPath(record, m.sourcePath) : dynamic.get(field);
    try {
      v = runChainInBrowser(m.transforms, v, record, m.id, diagnostics, regexReplace);
      writePath(out, m.targetPath, v);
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

/** As the runner's evaluateTemplate. Undefined for what only a run can tell: JavaScript, AI, and templates that use them. */
function previewDynamicFields(record: unknown, fields: DynamicFieldDTO[]): Map<string, string | undefined> {
  const byName = new Map(fields.filter((f) => f.scope === '$').map((f) => [f.name, f]));
  const values = new Map<string, string | undefined>();
  const evaluate = (field: DynamicFieldDTO): string | undefined => {
    if (values.has(field.name)) return values.get(field.name);
    values.set(field.name, field.kind === 'template' ? '' : undefined); // '' for a field that uses itself
    if (field.kind !== 'template') return undefined;
    let text: string | undefined = '';
    for (const token of field.template?.tokens ?? []) {
      let part: string | undefined;
      if (token.kind === 'literal') part = token.value;
      else if (token.path.startsWith('$dynamic.')) {
        const used = byName.get(token.path.slice('$dynamic.'.length).split('.')[0]!);
        part = used ? evaluate(used) : '';
      } else {
        const value = readPath(record, token.path) ?? '';
        part = typeof value === 'object' ? JSON.stringify(value) : String(value);
      }
      text = part === undefined || text === undefined ? undefined : text + part;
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

// SECURITY (Task 0.4, P0.2 — prototype-pollution guard): a user-authored
// target/source path is split on '.' and walked segment-by-segment. Without a
// guard, a segment named `__proto__`, `constructor`, or `prototype` would let a
// mapping reach Object.prototype and pollute it for the whole page (e.g.
// targetPath `$.__proto__.polluted`). We reject these segments. In writePath we
// THROW so the per-mapping try/catch in previewMapping surfaces a visible error
// diagnostic (silently skipping would confuse the author); in readPath we return
// undefined so a dangerous source segment can never leak a prototype member
// (e.g. the `constructor` function) into the output. NOTE for Wave 2.3 (which
// owns the rest of this directory): this guard is already in place — do not redo
// it; keep it if you refactor readPath/writePath.
const DANGEROUS_PATH_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);

function isDangerousSegment(seg: string): boolean {
  return DANGEROUS_PATH_SEGMENTS.has(seg);
}

// R3 finding #17 (verify): `[*]` array-scope segments appear in `FieldMappingDTO.scope`
// (e.g. `$.items[*]`) but NOT in `sourcePath`/`targetPath` for root-scoped mappings.
// Non-root scoped mappings are already skipped by `if (m.scope !== '$') continue` in
// previewMapping, so `[*]` does not reach readPath/writePath in practice today.
// However, if a future path were to include a bracket segment (e.g. `$.items[0].name`),
// the dot-split would produce `items[0]` as a literal key and silently miss the field.
// We explicitly detect and reject bracket segments here so the author sees a clear
// diagnostic rather than a silently undefined field.
const BRACKET_SEGMENT_RE = /\[/;

function readPath(value: unknown, path: string): unknown {
  if (path === '$') return value;
  const segs = path.replace(/^\$\.?/, '').split('.').filter(Boolean);
  let cur: unknown = value;
  for (const s of segs) {
    // Refuse to traverse prototype-chain accessors — never leak Object.prototype
    // members (functions, etc.) into preview output.
    if (isDangerousSegment(s)) return undefined;
    // Bracket segments (array index or [*]) are not supported by this dot-only walker.
    // Return undefined so the field is simply missing in preview — same as a path miss.
    if (BRACKET_SEGMENT_RE.test(s)) return undefined;
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[s];
  }
  return cur;
}

function writePath(target: Record<string, unknown>, path: string, value: unknown): void {
  const segs = path.replace(/^\$\.?/, '').split('.').filter(Boolean);
  // Reject the whole mapping up-front if ANY segment is a prototype accessor —
  // the caller's try/catch turns this into an error diagnostic.
  if (segs.some(isDangerousSegment)) {
    throw new Error(`Unsafe target path segment in "${path}" (prototype pollution rejected)`);
  }
  // R3 finding #17: bracket segments are not supported — throw a clear error
  // so the author sees a diagnostic rather than a silently incomplete output.
  if (segs.some(s => BRACKET_SEGMENT_RE.test(s))) {
    throw new Error(`Array-index/[*] path segments are not supported in browser preview: "${path}"`);
  }
  // A bare root path ('$') has no leaf key to write; the dot-walker cannot
  // replace `target` in place, so skip rather than write a stray 'undefined' key.
  if (segs.length === 0) return;
  let cur: Record<string, unknown> = target;
  for (let i = 0; i < segs.length - 1; i++) {
    const s = segs[i]!;
    // Only descend into an own object; otherwise create a fresh intermediate, so
    // that a colliding inherited key can't be reached. An object that is there can
    // be the sample's own, which must not change: what is written into is a copy.
    const child = Object.prototype.hasOwnProperty.call(cur, s) ? cur[s] : undefined;
    if (typeof child !== 'object' || child === null) cur[s] = {};
    else cur[s] = Array.isArray(child) ? [...(child as unknown[])] : { ...child };
    cur = cur[s] as Record<string, unknown>;
  }
  cur[segs[segs.length - 1]!] = value;
}
