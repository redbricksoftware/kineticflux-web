import type { TFunction } from 'i18next';
import type { ValidationError } from '@kineticflux/shared-dto/validators/types';
import type { UpgradeStatus } from '@/api/flows/componentUpgrade';
import type { FlowGraphWarning } from '@/api/flows/usePublishFlow';
import { HIDDEN_BY_SVC } from './hiddenBySvc';
import { shortId } from './stepNames';
import { isUuid } from './uuid';

/** svc sends back what the step holds. If that is no id, somebody may have typed the secret itself there. */
const secretIdOf = (value: string): string => (isUuid(value) ? shortId(value) : '••••••••');

/**
 * Format a ValidationError into a localized string.
 *
 * Pass the `t` function from `useTranslation('canvas')` for localized output.
 * `nameOf` says what to call a step, see `stepNames`. Without it that is the start of its id.
 *
 * The `t` parameter is required; callers outside the canvas that have not yet
 * been migrated must obtain `t` themselves (see DONE_WITH_CONCERNS in the R1
 * commit — `ErrorDetailsModal.tsx` is an out-of-scope call site that still
 * needs to be updated).
 */
export function formatValidationError(e: ValidationError, t: TFunction, nameOf: (nodeId: string) => string = shortId): string {
  // FLOW_INTERFACE_INVALID_FIELD_TYPE is not yet a member of the shared-dto ValidationError
  // union — the svc side of this fix is landing in parallel and the type bump hasn't landed.
  // Handled ahead of the switch (rather than as a `case`) because tsc's switch-label
  // comparability check (TS2678) rejects a literal absent from the discriminant union; a plain
  // `===` against a widened `string` has no such restriction. Fold into the switch once
  // shared-dto adds the variant.
  const code = (e as { code: string }).code;
  // Of svc only, so these are not in the union either.
  if (code === 'INVALID_SCHEDULE') {
    const { nodeId, message, zone } = e as unknown as { nodeId: string; message: string; zone?: string };
    if (zone) return t('saveErrors.invalidScheduleZone', { nodeId: nameOf(nodeId), zone });
    return t('saveErrors.invalidSchedule', { nodeId: nameOf(nodeId), message });
  }
  if (code === 'MEMORY_ON_PREM_AGENT') return t('saveErrors.memoryOnPremAgent', { nodeId: nameOf((e as unknown as { nodeId: string }).nodeId) });
  if (code === 'TIER_NOT_AVAILABLE' || code === 'TIER_STATIC_CAPABILITY_MISS') {
    const { nodeId, tierKey, tierVersion } = e as unknown as { nodeId: string; tierKey: string; tierVersion: string | null };
    const tier = [t(`input.tier.${tierKey}`, { defaultValue: tierKey }), tierVersion].filter(Boolean).join(' ');
    return t(code === 'TIER_NOT_AVAILABLE' ? 'saveErrors.tierNotAvailable' : 'saveErrors.tierLacksCapability', { nodeId: nameOf(nodeId), tier });
  }
  if (code === 'COMPONENT_UPGRADE') {
    const { nodeId, status, questions = [] } = e as unknown as { nodeId: string; status: UpgradeStatus; questions?: { input: string }[] };
    if (status === 'newer') return t('saveErrors.componentNewer', { nodeId: nameOf(nodeId) });
    if (status === 'failed') return t('saveErrors.componentUpgradeFailed', { nodeId: nameOf(nodeId) });
    const fields = [...new Set(questions.map(({ input }) => input))].join(', ');
    return fields ? t('saveErrors.componentUpgradeAsks', { nodeId: nameOf(nodeId), fields }) : t('saveErrors.componentUpgradeOpen', { nodeId: nameOf(nodeId) });
  }
  if (code === 'HIDDEN_VALUE') {
    const { nodeId, inputName } = e as unknown as { nodeId: string; inputName: string };
    return t('saveErrors.hiddenValue', { nodeId: nameOf(nodeId), inputName, mark: HIDDEN_BY_SVC });
  }
  if (code === 'FLOW_INTERFACE_INVALID_FIELD_TYPE') {
    // Current svc payload only sends {code, nodeId, fieldName}; value/allowed are an
    // anticipated future addition, so degrade gracefully when they're absent.
    const err = e as unknown as { nodeId: string; fieldName: string; value?: string; allowed?: readonly string[] };
    return err.value !== undefined && err.allowed !== undefined
      ? t('saveErrors.flowInterfaceInvalidFieldType', { nodeId: nameOf(err.nodeId), fieldName: err.fieldName, value: err.value, allowed: err.allowed.join(', ') })
      : t('saveErrors.flowInterfaceInvalidFieldTypeUnknown', { nodeId: nameOf(err.nodeId), fieldName: err.fieldName });
  }
  switch (e.code) {
    case 'MISSING_REQUIRED_INPUT':
      return t('saveErrors.missingRequiredInput', { nodeId: nameOf(e.nodeId), inputName: e.inputName });
    case 'INVALID_COMPONENT_CONFIG':
      return t('saveErrors.invalidComponentConfig', { nodeId: nameOf(e.nodeId), componentId: e.componentId, field: e.field, message: e.message });
    case 'UNKNOWN_INPUT':
      return t('saveErrors.unknownInput', { nodeId: nameOf(e.nodeId), inputName: e.inputName });
    case 'UNKNOWN_COMPONENT_ID':
      return t('saveErrors.unknownComponentId', { nodeId: nameOf(e.nodeId), componentId: e.componentId });
    case 'INVALID_ENUM_VALUE':
      return t('saveErrors.invalidEnumValue', { nodeId: nameOf(e.nodeId), inputName: e.inputName, value: e.value, allowed: e.allowed.join(', ') });
    case 'INVALID_TYPE':
      return t('saveErrors.invalidType', { nodeId: nameOf(e.nodeId), inputName: e.inputName, expected: e.expected });
    case 'EDGE_DANGLING_SOURCE':
      return t('saveErrors.edgeDanglingSource', { edgeId: shortId(e.edgeId), nodeId: nameOf(e.nodeId) });
    case 'EDGE_DANGLING_TARGET':
      return t('saveErrors.edgeDanglingTarget', { edgeId: shortId(e.edgeId), nodeId: nameOf(e.nodeId) });
    case 'DUPLICATE_NODE_ID':
      return t('saveErrors.duplicateNodeId', { nodeId: nameOf(e.nodeId) });
    case 'DUPLICATE_EDGE_ID':
      return t('saveErrors.duplicateEdgeId', { edgeId: shortId(e.edgeId) });
    case 'CYCLE_DETECTED':
      return t('saveErrors.cycleDetected', { path: e.nodeIds.map(nameOf).join(' → ') });
    case 'UNKNOWN_OUTPUT_HANDLE':
      return t('saveErrors.unknownOutputHandle', { edgeId: shortId(e.edgeId), sourceHandle: e.sourceHandle, sourceNodeId: nameOf(e.sourceNodeId) });
    case 'UNKNOWN_INPUT_HANDLE':
      return t('saveErrors.unknownInputHandle', { edgeId: shortId(e.edgeId), targetHandle: e.targetHandle, targetNodeId: nameOf(e.targetNodeId) });
    case 'INPUT_TYPE_INCOMPATIBLE':
      return t('saveErrors.inputTypeIncompatible', { edgeId: shortId(e.edgeId), targetHandle: e.targetHandle, targetNodeId: nameOf(e.targetNodeId) });
    case 'HANDLE_TYPE_MISMATCH':
      return t('saveErrors.handleTypeMismatch', { edgeId: shortId(e.edgeId), sourceHandleType: e.sourceHandleType, targetAccepts: e.targetAccepts.join(', ') });
    case 'SECRET_REF_NOT_FOUND':
      return t('saveErrors.secretRefNotFound', { nodeId: nameOf(e.nodeId), secretRefId: secretIdOf(e.secretRefId) });
    case 'SECRET_REF_WRONG_ORG':
      return t('saveErrors.secretRefWrongOrg', { nodeId: nameOf(e.nodeId), secretRefId: secretIdOf(e.secretRefId) });
    case 'SECRET_REF_INACTIVE':
      return t('saveErrors.secretRefInactive', { nodeId: nameOf(e.nodeId), secretRefId: secretIdOf(e.secretRefId) });
    case 'SECRET_VAULT_MISSING':
      return t('saveErrors.secretVaultMissing', { nodeId: nameOf(e.nodeId), secretRefId: secretIdOf(e.secretRefId) });
    case 'TEMPLATE_PARSE_ERROR':
      return t('saveErrors.templateParseError', { nodeId: nameOf(e.nodeId), inputName: e.inputName, offset: e.offset, message: e.message });
    case 'TEMPLATE_UNKNOWN_NODE_REF':
      return t('saveErrors.templateUnknownNodeRef', { nodeId: nameOf(e.nodeId), inputName: e.inputName, referencedNodeId: nameOf(e.referencedNodeId) });
    case 'TEMPLATE_UNREACHABLE_NODE':
      return t('saveErrors.templateUnreachableNode', { nodeId: nameOf(e.nodeId), inputName: e.inputName, referencedNodeId: nameOf(e.referencedNodeId) });
    case 'TEMPLATE_UNKNOWN_PATH':
      return t('saveErrors.templateUnknownPath', { nodeId: nameOf(e.nodeId), inputName: e.inputName, path: e.path, referencedNodeId: nameOf(e.referencedNodeId) });
    case 'TEMPLATE_DATA_JSON_INVALID':
      return t('saveErrors.templateDataJsonInvalid', { nodeId: nameOf(e.nodeId), inputName: e.inputName, message: e.message });
    case 'TEMPLATE_PATH_UNRESOLVED':
      return t('saveErrors.templatePathUnresolved', { nodeId: nameOf(e.nodeId), inputName: e.inputName, path: e.path, referencedNodeId: nameOf(e.referencedNodeId) });
    case 'TEMPLATE_OBJECT_IN_STRING':
      return t('saveErrors.templateObjectInString', { nodeId: nameOf(e.nodeId), inputName: e.inputName, path: e.path, referencedNodeId: nameOf(e.referencedNodeId), actualType: e.actualType });
    case 'TEMPLATE_JSON_PARSE_AFTER_RESOLVE':
      return t('saveErrors.templateJsonParseAfterResolve', { nodeId: nameOf(e.nodeId), inputName: e.inputName, message: e.message });
    case 'TEMPLATE_LOOP_REF_OUTSIDE_BODY':
      return t('saveErrors.templateLoopRefOutsideBody', { nodeId: nameOf(e.nodeId), inputName: e.inputName });
    case 'TEMPLATE_LOOP_PARENT_OVERFLOW':
      return t('saveErrors.templateLoopParentOverflow', { nodeId: nameOf(e.nodeId), inputName: e.inputName, parentCount: e.parentCount, nestingDepth: e.nestingDepth });
    case 'TEMPLATE_LOOP_UNKNOWN_FIELD':
      return t('saveErrors.templateLoopUnknownField', { nodeId: nameOf(e.nodeId), inputName: e.inputName, fieldName: e.fieldName });
    case 'FLOW_INTERFACE_INVALID_FIELD_NAME':
      return t('saveErrors.flowInterfaceInvalidFieldName', { nodeId: nameOf(e.nodeId), fieldName: e.fieldName });
    case 'FLOW_INTERFACE_DUPLICATE_FIELD':
      return t('saveErrors.flowInterfaceDuplicateField', { nodeId: nameOf(e.nodeId), fieldName: e.fieldName });
    case 'FLOW_INTERFACE_ENUM_MISSING_VALUES':
      return t('saveErrors.flowInterfaceEnumMissingValues', { nodeId: nameOf(e.nodeId), fieldName: e.fieldName });
    case 'FLOW_INTERFACE_MULTIPLE_TRIGGERS':
      return t('saveErrors.flowInterfaceMultipleTriggers', { nodeId: nameOf(e.nodeId) });
    case 'INVALID_TIMEZONE':
      return t('saveErrors.invalidTimezone', { nodeId: nameOf(e.nodeId), inputName: e.inputName, zone: e.zone });
    case 'INVALID_DATE_INPUT':
      return t('saveErrors.invalidDateInput', { nodeId: nameOf(e.nodeId), inputName: e.inputName, actualType: e.actualType, referencedNodeId: nameOf(e.referencedNodeId) });
    case 'RESERVED_NODE_ID':
      return t('saveErrors.reservedNodeId', { nodeId: e.nodeId });
    case 'EMPTY_GRAPH':
      return t('saveErrors.emptyGraph', { reason: e.reason });
    default:
      // Exhaustiveness is enforced by the shared-dto ValidationError union at compile time,
      // but that union can grow (new error codes) on a routine shared-dto bump before this
      // file adds a matching case. Fall back gracefully instead of hard-failing tsc.
      return t('saveErrors.unknownValidationError', { code: (e as { code: string }).code });
  }
}

/** svc says who has the lock, unless that person has left the organization. */
export const lockedByText = (name: string | null | undefined, t: TFunction): string => t('publish.lockedBy', { who: name ?? t('saveConflict.unknownUser') });

/** Why no run can ever execute a step, as a localized sentence. `t` is bound to 'canvas'. */
export function formatNeverRuns(w: FlowGraphWarning, t: TFunction, nameOf: (nodeId: string) => string): string {
  const nodeId = nameOf(w.nodeId);
  return w.inputNames.length === 0
    ? t('publish.neverStarts', { nodeId })
    : t('publish.neverSupplied', { nodeId, inputNames: w.inputNames.map((name) => `'${name}'`).join(', ') });
}
