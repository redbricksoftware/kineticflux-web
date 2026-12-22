/**
 * applyUpgrade — web-side vertex upgrade wrapper.
 *
 * Implements the algorithm of runner's upgradeVertex (§7 of the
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
// WEB-ARCH-002: COMPATIBLE_JS_TYPES used to be an independently hand-maintained
// copy of runner/src/engine/upgradeVertex.ts's identical map, and had already
// drifted once (CONNECTOR_INSTANCE/JSON_SCHEMA silently nulled on upgrade). Now
// single-sourced in shared-dto so both sides can't drift again.
import { COMPATIBLE_JS_TYPES } from '@kineticflux/shared-dto/utils/compatibleJsTypes';
import type { CompatibleJsType } from '@kineticflux/shared-dto/utils/compatibleJsTypes';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { RESERVED_NODE_DATA_KEYS, VERTEX_SAMPLE_OUTPUTS_KEY } from '@kineticflux/shared-dto/templates/templateFieldClassification';
import { isInputActive } from '../canvasHelpers';

export interface ApplyUpgradeResult {
  node: Node<ComponentNodeData>;
  requiresReview: string[];
  droppedInputs: string[];
}

type JsType = CompatibleJsType | 'absent';

function jsTypeOf(value: unknown): JsType {
  if (value === null || value === undefined) return 'absent';
  if (Array.isArray(value)) return 'array';
  return typeof value as JsType;
}

function isCompatible(inputType: string, value: unknown): boolean {
  if (value === null || value === undefined) return true;
  const expected = (COMPATIBLE_JS_TYPES as Record<string, JsType | undefined>)[inputType];
  if (expected === 'any') return true;
  // JSON of either shape: svc and the runner accept an array here, and the fields
  // that a flow trigger declares are one.
  if (inputType === InputTypeENUM.DATA && Array.isArray(value)) return true;
  return jsTypeOf(value) === expected;
}

/**
 * What a step holds besides the inputs of its component, such as its error policy.
 * It outlives an upgrade. Keep it equal to NON_INPUT_RESERVED_KEYS in svc's
 * flowGraph.validator.ts, which lets the same keys through on save.
 */
const STEP_KEYS: ReadonlySet<string> = new Set([...RESERVED_NODE_DATA_KEYS, 'config', VERTEX_SAMPLE_OUTPUTS_KEY]);

export function applyUpgrade(
  node: Node<ComponentNodeData>,
  liveManifest: ComponentManifestDTO,
): ApplyUpgradeResult {
  // 1. Start from everything the step holds.
  const inputs: Record<string, unknown> = { ...node.data };

  // 2. No migrators in v1 — skip the migration loop.

  // 3. Walk live inputs: take out type-changed values, flag review.
  const requiresReview: string[] = [];
  const liveInputNames = new Set<string>();
  for (const input of liveManifest.inputs) {
    liveInputNames.add(input.name);
    // The canvas hides it, and save and run skip it, so nobody could review it.
    if (!isInputActive(input, inputs)) continue;
    const value = inputs[input.name];
    const isMissing = value === undefined || value === null;
    const required = 'required' in input && (input as { required?: boolean }).required === true;
    if (isMissing) {
      if (required) requiresReview.push(input.name);
      continue;
    }
    if (!isCompatible(input.type, value)) {
      delete inputs[input.name]; // not null, which is a wrong value too
      requiresReview.push(input.name);
    }
  }

  // 4. Drop inputs not in the live manifest. A step key that is an input as well
  //    (the Data Mapper's `config`) was checked above.
  const droppedInputs: string[] = [];
  for (const name of Object.keys(inputs)) {
    if (!liveInputNames.has(name) && !STEP_KEYS.has(name)) {
      droppedInputs.push(name);
      delete inputs[name];
    }
  }

  // 5. Stamp the new version.
  const newData: ComponentNodeData = {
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
