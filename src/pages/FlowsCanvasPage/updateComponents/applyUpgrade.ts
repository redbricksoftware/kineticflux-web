/**
 * applyUpgrade — web-side vertex upgrade wrapper.
 *
 * Implements the same algorithm as runner's upgradeVertex (§7 of the
 * component-lifecycle-versioning spec) without importing the runner package
 * (which carries NestJS/TypeORM transitive deps incompatible with the browser).
 *
 * Migrators are intentionally empty in v1 — all components ship at version 1
 * and no field-rename scripts have been authored yet. If a breaking bump ever
 * ships with a migrator, the runner would need to re-export a
 * MIGRATORS_BY_COMPONENT_ID map and we'd consume it here.
 */
import type { Node } from '@xyflow/react';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import type { ComponentNodeData } from '@kineticflux/shared-dto/components/component-node.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';

export interface ApplyUpgradeResult {
  node: Node<ComponentNodeData>;
  requiresReview: string[];
  droppedInputs: string[];
}

type JsType = 'string' | 'number' | 'boolean' | 'object' | 'array' | 'any' | 'absent';

// Record<InputTypeENUM, JsType> enforces exhaustiveness — the compiler will error if a
// new InputTypeENUM member is added without a corresponding entry here (mirrors
// runner/src/engine/upgradeVertex.ts which uses the same exhaustive map).
const COMPATIBLE_JS_TYPES: Record<InputTypeENUM, JsType> = {
  [InputTypeENUM.STRING]: 'string',
  [InputTypeENUM.MULTILINE_STRING]: 'string',
  [InputTypeENUM.SECRET]: 'string',
  [InputTypeENUM.SECRET_FILE]: 'string',
  [InputTypeENUM.DROPDOWN]: 'string',
  [InputTypeENUM.TAB]: 'string',
  [InputTypeENUM.INTEGER]: 'number',
  [InputTypeENUM.BOOLEAN]: 'boolean',
  [InputTypeENUM.MULTISELECT]: 'array',
  [InputTypeENUM.DATA]: 'object',
  [InputTypeENUM.TABLE]: 'array',
  [InputTypeENUM.DATA_MAPPER_CONFIG]: 'object',
  [InputTypeENUM.HANDLE]: 'any',
  // These two were previously missing; the runner canonical reference includes them.
  // Their absence caused connector bindings (CONNECTOR_INSTANCE) and JSON schemas
  // (JSON_SCHEMA) to be silently nulled during upgrade.
  [InputTypeENUM.CONNECTOR_INSTANCE]: 'string',
  [InputTypeENUM.JSON_SCHEMA]: 'object',
};

function jsTypeOf(value: unknown): JsType {
  if (value === null || value === undefined) return 'absent';
  if (Array.isArray(value)) return 'array';
  return typeof value as JsType;
}

function isCompatible(inputType: string, value: unknown): boolean {
  if (value === null || value === undefined) return true;
  const expected = (COMPATIBLE_JS_TYPES as Record<string, JsType | undefined>)[inputType];
  if (expected === 'any') return true;
  return jsTypeOf(value) === expected;
}

const RESERVED_KEYS = new Set(['componentId', 'componentVersion']);

export function applyUpgrade(
  node: Node<ComponentNodeData>,
  liveManifest: ComponentManifestDTO,
): ApplyUpgradeResult {
  const oldData = node.data as Record<string, unknown>;

  // 1. Split into reserved keys and input values.
  const reserved: Record<string, unknown> = {};
  const inputs: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(oldData)) {
    if (RESERVED_KEYS.has(k)) reserved[k] = v;
    else inputs[k] = v;
  }

  // 2. No migrators in v1 — skip the migration loop.

  // 3. Walk live inputs: null type-changed values, flag review.
  const requiresReview: string[] = [];
  const liveInputNames = new Set<string>();
  for (const input of liveManifest.inputs) {
    liveInputNames.add(input.name);
    const value = inputs[input.name];
    const isMissing = value === undefined || value === null;
    const required = 'required' in input && (input as { required?: boolean }).required === true;
    if (isMissing) {
      if (required) requiresReview.push(input.name);
      continue;
    }
    if (!isCompatible(input.type, value)) {
      inputs[input.name] = null;
      requiresReview.push(input.name);
    }
  }

  // 4. Drop inputs not in the live manifest.
  const droppedInputs: string[] = [];
  for (const name of Object.keys(inputs)) {
    if (!liveInputNames.has(name)) {
      droppedInputs.push(name);
      delete inputs[name];
    }
  }

  // 5. Stamp the new version.
  const newData: ComponentNodeData = {
    ...(reserved as ComponentNodeData),
    ...inputs,
    componentId: liveManifest.componentId,
    componentVersion: liveManifest.version,
  };

  return {
    node: { ...node, data: newData },
    requiresReview,
    droppedInputs,
  };
}
