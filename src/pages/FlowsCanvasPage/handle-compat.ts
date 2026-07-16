import type {
  ComponentManifestDTO,
  InputDefinitionDTO,
  OutputDefinitionDTO,
} from '@kineticflux/shared-dto/components/component.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';

/**
 * Per-input-type compatibility table for the per-input-handle-override
 * pattern (langflow-style): every non-HANDLE input also gets an optional
 * handle dot whose accepts is determined by the input's underlying type.
 *
 * STRING/MULTILINE_STRING accept JSON too — at runtime gatherInputsForVertex
 * stringifies object/array values via JSON.stringify so a Webhook.body (json)
 * wired into Agent.input (multilineString) becomes a JSON-stringified prompt.
 *
 * SECRET / SECRET_FILE / TABLE / DATA_MAPPER_CONFIG / TAB are NOT wirable —
 * either they hold credentials (SECRET), or they need editor-driven
 * structured input that doesn't make sense to receive from upstream.
 *
 * Returns null when the input type is not wirable at all (canvas should
 * not allow a connection regardless).
 */
function effectiveAcceptsForInput(inputType: InputTypeENUM): string[] | null {
  switch (inputType) {
    case InputTypeENUM.HANDLE:
      // HANDLE inputs use their own `accepts` field; caller handles that path.
      return null;
    case InputTypeENUM.STRING:
    case InputTypeENUM.MULTILINE_STRING:
      return ['string', 'json', 'number', 'boolean', 'RunError'];
    case InputTypeENUM.INTEGER:
      return ['number', 'string'];
    case InputTypeENUM.BOOLEAN:
      return ['boolean', 'string'];
    case InputTypeENUM.DROPDOWN:
    case InputTypeENUM.MULTISELECT:
      return ['string', 'json'];
    case InputTypeENUM.DATA:
      return ['json', 'string', 'number', 'boolean', 'RunError'];
    case InputTypeENUM.SECRET:
    case InputTypeENUM.SECRET_FILE:
    case InputTypeENUM.TABLE:
    case InputTypeENUM.DATA_MAPPER_CONFIG:
    case InputTypeENUM.TAB:
      return null;
    default:
      return null;
  }
}

/**
 * Wire types that are plain JSON scalar values. An input that accepts 'json'
 * (meaning: any JSON value) also accepts these — without this subtyping rule,
 * schema-derived scalar outputs (e.g. `totalSize` typed 'number' from the
 * component's Zod outputSchema, wiring audit 2026-07-16 W5) would LOSE their
 * wirability into json-accepting HANDLE inputs (filter, data-mapper, merge…)
 * the moment they gained INTEGER/BOOLEAN wirability. Runtime handles
 * (LlmClient, Tool[], RunError, file…) are deliberately NOT json-subtypes.
 * Mirrors svc/src/flows/services/handle-accepts.ts — keep in sync.
 */
const JSON_SCALAR_TYPES: ReadonlySet<string> = new Set(['string', 'number', 'boolean']);

/**
 * True when an output of wire type `sourceType` may feed an input whose
 * effective accepts list is `accepts`: exact membership, or the scalar⊂json
 * rule above. Use this everywhere instead of raw `accepts.includes(...)`.
 */
export function wireTypeSatisfies(sourceType: string, accepts: readonly string[]): boolean {
  return accepts.includes(sourceType) || (accepts.includes('json') && JSON_SCALAR_TYPES.has(sourceType));
}

/**
 * Resolve the wire type for a manifest output. HANDLE outputs carry their
 * declared `handleType`; DATA outputs default to 'json' per the
 * DataOutputDTO contract in runner/src/engine/output.ts. Returns null for
 * outputs that are not wirable.
 */
export function effectiveSourceTypeForOutput(out: OutputDefinitionDTO): string | null {
  if (out.type === 'HANDLE') return out.handleType;
  if (out.type === 'DATA') return out.handleType ?? 'json';
  return null;
}

/**
 * The set of wire types this input will accept from an upstream output.
 * Combines the explicit `accepts` field on HANDLE inputs with the
 * per-input-handle-override table for non-HANDLE inputs. Returns null when
 * the input is not wirable (noHandle, SECRET, TABLE, etc.).
 */
export function effectiveAcceptsForInputDef(inp: InputDefinitionDTO): string[] | null {
  if ('noHandle' in inp && (inp as { noHandle?: boolean }).noHandle === true) return null;
  if (inp.type === InputTypeENUM.HANDLE) {
    return Array.isArray(inp.accepts) ? inp.accepts : [inp.accepts];
  }
  return effectiveAcceptsForInput(inp.type);
}

/**
 * Compact compatibility profile for a component, used by the palette
 * "Compatible with selection" filter. Two components are compatible if
 * either's outputs include any handleType in the other's `inAccepts`.
 */
export interface CompatProfile {
  outHandleTypes: Set<string>;
  inAccepts: Set<string>;
}

export function profileFromManifest(m: ComponentManifestDTO): CompatProfile {
  const outHandleTypes = new Set<string>();
  for (const o of m.outputs) {
    const t = effectiveSourceTypeForOutput(o);
    if (t !== null) outHandleTypes.add(t);
  }
  const inAccepts = new Set<string>();
  for (const i of m.inputs) {
    const accepts = effectiveAcceptsForInputDef(i);
    if (accepts === null) continue;
    for (const a of accepts) inAccepts.add(a);
  }
  return { outHandleTypes, inAccepts };
}
