import type { DataMapperConfigDTO } from '@integrationbuilder/shared-dto';

/**
 * Browser-side preview of a Data Mapper run.
 *
 * Phase 1b: only direct-copy mappings (no transforms). Phase 1c adds
 * built-in transforms inline; JS transforms in 1c will require a
 * server-preview endpoint since `isolated-vm` cannot run in the browser.
 *
 * Phase 2 will support non-`$` scopes (per-array-element mapping); for now
 * any mapping with `scope !== '$'` is skipped.
 */
export function previewMapping(record: unknown, config: DataMapperConfigDTO): unknown {
  if (record === undefined || record === null) return null;
  const out: Record<string, unknown> = {};
  for (const m of config.mappings) {
    if (m.scope !== '$') continue;          // Phase 2
    if (m.transforms.length > 0) continue;  // Phase 1c
    const v = readPath(record, m.sourcePath);
    writePath(out, m.targetPath, v);
  }
  return config.outputMode === 'wrapInArray' ? [out] : out;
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
