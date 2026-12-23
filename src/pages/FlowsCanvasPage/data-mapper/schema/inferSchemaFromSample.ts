import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';

/** Valid scalar types accepted by SchemaTreeDTO. */
const VALID_SCALAR_TYPES = new Set(['string', 'number', 'boolean', 'null']);

/**
 * Keys that must never become fields in an inferred schema: assigning
 * `__proto__` via bracket notation silently invokes the setter and corrupts the
 * prototype chain instead of creating an own property; `constructor` and
 * `prototype` can also cause unexpected behaviour.  See runtimePreview.ts:72
 * for the same guard on the data-flow path.  (web-22-F1)
 */
const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** The schema of one record. A run maps the items of a list one by one, so for a list that is the schema of an item. */
export const recordSchemaOf = (schema: SchemaTreeDTO): SchemaTreeDTO => (schema.kind === 'array' ? schema.element : schema);

/**
 * Pure JSON schema inference for the Data Mapper paste-sample flow.
 *
 * Walks an arbitrary JSON value and returns a `SchemaTreeDTO`:
 * - `null` / `undefined` → optional null scalar
 * - arrays → `array` with element inferred from the first non-undefined item.
 *   Empty arrays and all-undefined arrays default to an optional null element.
 * - objects → `object` with each field inferred recursively; fields whose
 *   value is `null` become optional null scalars
 * - non-JSON typeof values (function, symbol, undefined) → degrade to null scalar
 * - everything else falls back to the runtime `typeof` as the scalar type
 *
 * Spec §7 / R3 finding #1
 */
export function inferSchemaFromSample(value: unknown, makeOptional = false): SchemaTreeDTO {
  if (value === null || value === undefined) {
    return { kind: 'scalar', scalarType: 'null', optional: true };
  }
  if (Array.isArray(value)) {
    // Find the first element that is not undefined (handles sparse arrays).
    const firstDefined = value.find((el) => el !== undefined);
    if (firstDefined === undefined) {
      // Empty array or all-undefined sparse array — degrade to optional null element.
      return {
        kind: 'array',
        optional: makeOptional,
        element: { kind: 'scalar', scalarType: 'null', optional: true },
      };
    }
    return {
      kind: 'array',
      optional: makeOptional,
      element: inferSchemaFromSample(firstDefined),
    };
  }
  if (typeof value === 'object') {
    // Use a null-prototype object so that bracket assignment of `__proto__`
    // creates an own property instead of invoking the setter.  Also skip
    // keys from the reserved set as an extra safety net (mirrors the guard
    // in runtimePreview.ts).  See web-22-F1.
    const fields: Record<string, SchemaTreeDTO> = Object.create(null) as Record<string, SchemaTreeDTO>;
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (RESERVED_KEYS.has(k)) continue;
      fields[k] = inferSchemaFromSample(v);
    }
    return { kind: 'object', optional: makeOptional, fields };
  }
  const rawType = typeof value;
  // Guard: non-JSON typeof values (function, symbol, bigint, undefined) are
  // not valid SchemaScalarType values — degrade to 'null' to avoid storing
  // an invalid DTO.
  const scalarType = VALID_SCALAR_TYPES.has(rawType) ? rawType as 'string' | 'number' | 'boolean' | 'null' : 'null';
  return { kind: 'scalar', scalarType, optional: makeOptional };
}
