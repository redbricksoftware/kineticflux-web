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
import type { ComponentManifestDTO, InputDefinitionDTO } from '@kineticflux/shared-dto/components/component.dto';
import type { ComponentNodeData } from '@kineticflux/shared-dto/components/component-node.dto';
// WEB-ARCH-002: COMPATIBLE_JS_TYPES used to be an independently hand-maintained
// copy of runner/src/engine/upgradeVertex.ts's identical map, and had already
// drifted once (CONNECTOR_INSTANCE/JSON_SCHEMA silently nulled on upgrade). Now
// single-sourced in shared-dto so both sides can't drift again.
import { COMPATIBLE_JS_TYPES } from '@kineticflux/shared-dto/utils/compatibleJsTypes';
import type { CompatibleJsType } from '@kineticflux/shared-dto/utils/compatibleJsTypes';
import { RESERVED_NODE_DATA_KEYS, VERTEX_SAMPLE_OUTPUTS_KEY } from '@kineticflux/shared-dto/templates/templateFieldClassification';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { isUuid } from '@/lib/uuid';
import { isInputActive, mayBecomeActive, offeredValues } from '../canvasHelpers';

/** A value that the update takes away: its input is gone, takes another type now, or does not offer this choice any more. */
export interface LostValue {
  name: string;
  /** The label of the input, if the new version still has it. */
  label?: string;
  value: unknown;
  /** The new version keeps it as a secret. For what others hold see `mayHoldSecret`. */
  isSecret: boolean;
}

export interface ApplyUpgradeResult {
  node: Node<ComponentNodeData>;
  requiresReview: string[];
  droppedInputs: string[];
  lost: LostValue[];
  /** Required inputs that nothing supplies: no value, no wire, no default. */
  needed: { name: string; label: string }[];
}

/** An empty field or an empty list is no loss. */
const isEmpty = (value: unknown): boolean =>
  value === null || value === undefined || (typeof value === 'string' ? value.trim() === '' : typeof value === 'object' && Object.keys(value).length === 0);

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
  if (inputType === InputTypeENUM.INTEGER) return Number.isInteger(value);
  return jsTypeOf(value) === expected;
}

const SECRET_TYPES: ReadonlySet<InputTypeENUM> = new Set([InputTypeENUM.SECRET, InputTypeENUM.SECRET_FILE]);

/** What of a value the input does not take any more, and what is left of it. Undefined if it takes all of it. */
function takenFrom(
  input: InputDefinitionDTO,
  value: unknown,
  offered: readonly string[] | null,
  savedSecrets: ReadonlySet<string> | undefined,
): { lost: unknown; left?: unknown } | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isCompatible(input.type, value)) return { lost: value };
  if (value === '') return undefined;
  // Such an input holds the id of a saved secret. A text that was typed when it was a plain one is none.
  if (SECRET_TYPES.has(input.type)) return (savedSecrets ? savedSecrets.has(value as string) : isUuid(value as string)) ? undefined : { lost: value };
  if (!offered) return undefined;
  if (!Array.isArray(value)) return offered.includes(value as string) ? undefined : { lost: value };
  const gone = (value as unknown[]).filter((v) => !offered.includes(v as string));
  if (gone.length === 0) return undefined;
  return gone.length === value.length ? { lost: value } : { lost: gone, left: (value as unknown[]).filter((v) => !gone.includes(v)) };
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
  wired: ReadonlySet<string> = new Set(),
  /** The ids of the saved secrets, once they are known. Until then any id counts as one. */
  savedSecrets?: ReadonlySet<string>,
): ApplyUpgradeResult {
  // 1. Start from everything the step holds.
  const inputs: Record<string, unknown> = { ...node.data };

  // 2. No migrators in v1 — skip the migration loop.

  // 3. Walk live inputs: take out type-changed values, flag review.
  const requiresReview: string[] = [];
  const lost: LostValue[] = [];
  const needed: ApplyUpgradeResult['needed'] = [];
  const liveInputNames = new Set<string>();
  for (const input of liveManifest.inputs) {
    liveInputNames.add(input.name);
    // It says nothing, and svc refuses it, but for DATA, which takes any JSON.
    if (inputs[input.name] === null && input.type !== InputTypeENUM.DATA) delete inputs[input.name];
    // The canvas hides it, and save and run skip it, so nobody could review it.
    if (!mayBecomeActive(input, inputs, liveManifest.inputs, wired)) continue;
    const value = inputs[input.name];
    const taken = takenFrom(input, value, offeredValues(input, inputs, liveManifest.inputs, wired), savedSecrets);
    if (taken) {
      if (taken.left === undefined) delete inputs[input.name]; // not null, which is a wrong value too
      else inputs[input.name] = taken.left;
      if (!isEmpty(taken.lost)) lost.push({ name: input.name, label: input.displayName, value: taken.lost, isSecret: SECRET_TYPES.has(input.type) });
    }
    const left = inputs[input.name];
    const isMissing = left === '' || (left === undefined && isEmpty((input as { value?: unknown }).value));
    const isRequired = 'required' in input && input.required === true;
    const isNeeded = isRequired && isMissing && !wired.has(input.name) && isInputActive(input, inputs, liveManifest.inputs, wired);
    if (isNeeded) needed.push({ name: input.name, label: input.displayName ?? input.name });
    if (isNeeded || taken) requiresReview.push(input.name);
  }

  // 4. Drop inputs not in the live manifest. A step key that is an input as well
  //    (the Data Mapper's `config`) was checked above.
  const droppedInputs: string[] = [];
  for (const name of Object.keys(inputs)) {
    if (!liveInputNames.has(name) && !STEP_KEYS.has(name)) {
      droppedInputs.push(name);
      if (!isEmpty(inputs[name])) lost.push({ name, value: inputs[name], isSecret: false });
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
    lost,
    needed,
  };
}
