/**
 * R3 finding #20: centralized data-mapper utilities shared across the module.
 * Eliminates duplication of `emptyObjectTree`, `cryptoRandomId`, and the simple
 * (non-security-critical) `readPath` helper that was copy-pasted across files.
 *
 * NOTE: `runtimePreview.ts` has its own `readPath` with prototype-pollution guard
 * and bracket-segment rejection — that one is security-critical and intentionally
 * kept private to that module. This `readPath` is for UI purposes only (computing
 * the initial preview value for the transform editor). Do NOT merge the two.
 */

import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';

/** Canonical empty object schema tree. */
export function emptyObjectTree(): SchemaTreeDTO {
  return { kind: 'object', optional: false, fields: {} };
}

/**
 * Generate a crypto-random mapping/field id.
 * Falls back gracefully in environments without `crypto.randomUUID`.
 */
export function cryptoRandomId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'm_' + Math.random().toString(36).slice(2, 10);
}

/**
 * Walk a dot-notation JSONPath string against an arbitrary value.
 * Returns `undefined` for missing or unreachable paths.
 *
 * This is the simple, UI-only version — no prototype-pollution guard.
 * The security-hardened version lives in `runtimePreview.ts` and is
 * intentionally kept separate.
 */
export function readPathUi(value: unknown, path: string): unknown {
  if (path === '$') return value;
  const segs = path.replace(/^\$\.?/, '').split('.').filter(Boolean);
  let cur: unknown = value;
  for (const s of segs) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[s];
  }
  return cur;
}
