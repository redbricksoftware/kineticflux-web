import type { SchemaTreeDTO, SchemaScalarType } from '@kineticflux/shared-dto/dist/components/data-mapper/schema-tree.dto';

/**
 * Pure JSON schema inference for the Data Mapper paste-sample flow.
 *
 * Walks an arbitrary JSON value and returns a `SchemaTreeDTO`:
 * - `null` → optional null scalar
 * - arrays → `array` with element inferred from the first item (empty arrays
 *   default to an optional null element)
 * - objects → `object` with each field inferred recursively; fields whose
 *   value is `null` become optional null scalars
 * - everything else falls back to the runtime `typeof` as the scalar type
 *
 * Spec §7
 */
export function inferSchemaFromSample(value: unknown, makeOptional = false): SchemaTreeDTO {
  if (value === null) {
    return { kind: 'scalar', scalarType: 'null', optional: true };
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return {
        kind: 'array',
        optional: makeOptional,
        element: { kind: 'scalar', scalarType: 'null', optional: true },
      };
    }
    return {
      kind: 'array',
      optional: makeOptional,
      element: inferSchemaFromSample(value[0]),
    };
  }
  if (typeof value === 'object') {
    const fields: Record<string, SchemaTreeDTO> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      fields[k] = inferSchemaFromSample(v);
    }
    return { kind: 'object', optional: makeOptional, fields };
  }
  const scalarType = typeof value as SchemaScalarType;
  return { kind: 'scalar', scalarType, optional: makeOptional };
}
