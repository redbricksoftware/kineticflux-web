import { describe, it, expect, vi } from 'vitest';
import { formatValidationError } from './saveErrors';
import type { ValidationError } from '@kineticflux/shared-dto/validators/types';

// Stub TFunction: returns the first argument (the key) as the result.
// This lets us assert that the correct branch was taken without worrying about
// the exact translated string — just that the key and interpolations are correct.
const t = (key: string, _params?: Record<string, unknown>) => key;

// Build a partial ValidationError to test each code branch.
function e(code: string, extra: Record<string, unknown> = {}): ValidationError {
  return { code, ...extra } as unknown as ValidationError;
}

const nodeId = 'abc12345xyz';      // > 8 chars — shortId should truncate to 'abc12345'
const edgeId = 'edge0000abcd';
const shortNodeId = 'abc12345';    // what shortId produces for nodeId

describe('formatValidationError', () => {
  it('MISSING_REQUIRED_INPUT', () => {
    const result = formatValidationError(e('MISSING_REQUIRED_INPUT', { nodeId, inputName: 'prompt' }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.missingRequiredInput');
  });

  it('INVALID_COMPONENT_CONFIG', () => {
    const result = formatValidationError(e('INVALID_COMPONENT_CONFIG', { nodeId, componentId: 'core.x', field: 'f', message: 'm' }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.invalidComponentConfig');
  });

  it('UNKNOWN_INPUT', () => {
    const result = formatValidationError(e('UNKNOWN_INPUT', { nodeId, inputName: 'x' }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.unknownInput');
  });

  it('UNKNOWN_COMPONENT_ID', () => {
    const result = formatValidationError(e('UNKNOWN_COMPONENT_ID', { nodeId, componentId: 'bad.comp' }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.unknownComponentId');
  });

  it('INVALID_ENUM_VALUE', () => {
    const result = formatValidationError(e('INVALID_ENUM_VALUE', { nodeId, inputName: 'mode', value: 'bad', allowed: ['a', 'b'] }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.invalidEnumValue');
  });

  it('INVALID_TYPE', () => {
    const result = formatValidationError(e('INVALID_TYPE', { nodeId, inputName: 'count', expected: 'number' }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.invalidType');
  });

  it.each([
    ['newer', [], 'saveErrors.componentNewer {"nodeId":"abc12345"}'],
    ['failed', [], 'saveErrors.componentUpgradeFailed {"nodeId":"abc12345"}'],
    ['decide', [{ input: 'price' }, { input: 'raw' }, { input: 'raw' }], 'saveErrors.componentUpgradeAsks {"nodeId":"abc12345","fields":"price, raw"}'],
    ['review', [{ input: 'raw' }], 'saveErrors.componentUpgradeAsks {"nodeId":"abc12345","fields":"raw"}'],
    ['unstamped', [], 'saveErrors.componentUpgradeOpen {"nodeId":"abc12345"}'],
  ])('COMPONENT_UPGRADE of a step that is %s', (status, questions, text) => {
    const said = formatValidationError(e('COMPONENT_UPGRADE', { nodeId, from: null, to: 2, status, questions, message: 'raw' }), ((key: string, params: object) => `${key} ${JSON.stringify(params)}`) as never);
    expect(said).toBe(text);
  });

  it('EDGE_DANGLING_SOURCE', () => {
    const result = formatValidationError(e('EDGE_DANGLING_SOURCE', { edgeId, nodeId }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.edgeDanglingSource');
  });

  it('EDGE_DANGLING_TARGET', () => {
    const result = formatValidationError(e('EDGE_DANGLING_TARGET', { edgeId, nodeId }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.edgeDanglingTarget');
  });

  it('DUPLICATE_NODE_ID', () => {
    const result = formatValidationError(e('DUPLICATE_NODE_ID', { nodeId }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.duplicateNodeId');
  });

  it('DUPLICATE_EDGE_ID', () => {
    const result = formatValidationError(e('DUPLICATE_EDGE_ID', { edgeId }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.duplicateEdgeId');
  });

  it('CYCLE_DETECTED', () => {
    const result = formatValidationError(e('CYCLE_DETECTED', { nodeIds: [nodeId, 'b', 'c'] }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.cycleDetected');
  });

  it('UNKNOWN_OUTPUT_HANDLE', () => {
    const result = formatValidationError(e('UNKNOWN_OUTPUT_HANDLE', { edgeId, sourceHandle: 'out', sourceNodeId: nodeId }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.unknownOutputHandle');
  });

  it('UNKNOWN_INPUT_HANDLE', () => {
    const result = formatValidationError(e('UNKNOWN_INPUT_HANDLE', { edgeId, targetHandle: 'in', targetNodeId: nodeId }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.unknownInputHandle');
  });

  it('INPUT_TYPE_INCOMPATIBLE', () => {
    const result = formatValidationError(e('INPUT_TYPE_INCOMPATIBLE', { edgeId, targetHandle: 'in', targetNodeId: nodeId }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.inputTypeIncompatible');
  });

  it('HANDLE_TYPE_MISMATCH', () => {
    const result = formatValidationError(e('HANDLE_TYPE_MISMATCH', { edgeId, sourceHandleType: 'STRING', targetAccepts: ['DATA', 'JSON'] }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.handleTypeMismatch');
  });

  it.each(['SECRET_REF_NOT_FOUND', 'SECRET_REF_WRONG_ORG', 'SECRET_REF_INACTIVE', 'SECRET_VAULT_MISSING'])('%s does not repeat what is no id: it can be the password itself', (code) => {
    const say = vi.fn();
    formatValidationError(e(code, { nodeId, secretRefId: 'hunter2' }), say as never);
    expect(JSON.stringify(say.mock.calls)).not.toMatch(/hunter/);
    formatValidationError(e(code, { nodeId, secretRefId: '0b5f6f0e-6f0a-4a55-8f0e-2f7a5b1d9c3e' }), say as never);
    expect(say).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ secretRefId: '0b5f6f0e' }));
  });

  it('SECRET_REF_NOT_FOUND', () => {
    const result = formatValidationError(e('SECRET_REF_NOT_FOUND', { nodeId, secretRefId: 'sr-1' }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.secretRefNotFound');
  });

  it('SECRET_REF_WRONG_ORG', () => {
    const result = formatValidationError(e('SECRET_REF_WRONG_ORG', { nodeId, secretRefId: 'sr-1' }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.secretRefWrongOrg');
  });

  it('SECRET_REF_INACTIVE', () => {
    const result = formatValidationError(e('SECRET_REF_INACTIVE', { nodeId, secretRefId: 'sr-1' }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.secretRefInactive');
  });

  it('SECRET_VAULT_MISSING', () => {
    const result = formatValidationError(e('SECRET_VAULT_MISSING', { nodeId, secretRefId: 'sr-1' }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.secretVaultMissing');
  });

  it('TEMPLATE_PARSE_ERROR', () => {
    const result = formatValidationError(e('TEMPLATE_PARSE_ERROR', { nodeId, inputName: 'prompt', offset: 5, message: 'unexpected token' }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.templateParseError');
  });

  it('TEMPLATE_UNKNOWN_NODE_REF', () => {
    const result = formatValidationError(e('TEMPLATE_UNKNOWN_NODE_REF', { nodeId, inputName: 'x', referencedNodeId: 'n2' }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.templateUnknownNodeRef');
  });

  it('TEMPLATE_UNREACHABLE_NODE', () => {
    const result = formatValidationError(e('TEMPLATE_UNREACHABLE_NODE', { nodeId, inputName: 'x', referencedNodeId: 'n2' }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.templateUnreachableNode');
  });

  it('TEMPLATE_UNKNOWN_PATH', () => {
    const result = formatValidationError(e('TEMPLATE_UNKNOWN_PATH', { nodeId, inputName: 'x', path: 'a.b', referencedNodeId: 'n2' }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.templateUnknownPath');
  });

  it('TEMPLATE_DATA_JSON_INVALID', () => {
    const result = formatValidationError(e('TEMPLATE_DATA_JSON_INVALID', { nodeId, inputName: 'x', message: 'bad json' }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.templateDataJsonInvalid');
  });

  it('TEMPLATE_PATH_UNRESOLVED', () => {
    const result = formatValidationError(e('TEMPLATE_PATH_UNRESOLVED', { nodeId, inputName: 'x', path: 'a.b', referencedNodeId: 'n2' }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.templatePathUnresolved');
  });

  it('TEMPLATE_OBJECT_IN_STRING', () => {
    const result = formatValidationError(e('TEMPLATE_OBJECT_IN_STRING', { nodeId, inputName: 'x', path: 'a.b', referencedNodeId: 'n2', actualType: 'object' }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.templateObjectInString');
  });

  it('TEMPLATE_JSON_PARSE_AFTER_RESOLVE', () => {
    const result = formatValidationError(e('TEMPLATE_JSON_PARSE_AFTER_RESOLVE', { nodeId, inputName: 'x', message: 'bad json' }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.templateJsonParseAfterResolve');
  });

  it('TEMPLATE_LOOP_REF_OUTSIDE_BODY', () => {
    const result = formatValidationError(e('TEMPLATE_LOOP_REF_OUTSIDE_BODY', { nodeId, inputName: 'x' }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.templateLoopRefOutsideBody');
  });

  it('TEMPLATE_LOOP_PARENT_OVERFLOW', () => {
    const result = formatValidationError(e('TEMPLATE_LOOP_PARENT_OVERFLOW', { nodeId, inputName: 'x', parentCount: 3, nestingDepth: 2 }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.templateLoopParentOverflow');
  });

  it('TEMPLATE_LOOP_UNKNOWN_FIELD', () => {
    const result = formatValidationError(e('TEMPLATE_LOOP_UNKNOWN_FIELD', { nodeId, inputName: 'x', fieldName: 'items' }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.templateLoopUnknownField');
  });

  it('FLOW_INTERFACE_INVALID_FIELD_TYPE with value and allowed', () => {
    const calls: [string, Record<string, unknown>][] = [];
    const tSpy = (key: string, params?: Record<string, unknown>) => {
      calls.push([key, params ?? {}]);
      return key;
    };
    const result = formatValidationError(
      e('FLOW_INTERFACE_INVALID_FIELD_TYPE', { nodeId, fieldName: 'x', value: 'banana', allowed: ['STRING', 'NUMBER', 'BOOLEAN'] }),
      tSpy as never,
    );
    expect(result).toContain('saveErrors.flowInterfaceInvalidFieldType');
    const [key, params] = calls[0]!;
    expect(key).toBe('saveErrors.flowInterfaceInvalidFieldType');
    expect(params['fieldName']).toBe('x');
    expect(params['value']).toBe('banana');
    expect(params['allowed']).toBe('STRING, NUMBER, BOOLEAN');
  });

  it('FLOW_INTERFACE_INVALID_FIELD_TYPE degrades gracefully when value/allowed are absent (current svc payload)', () => {
    const calls: [string, Record<string, unknown>][] = [];
    const tSpy = (key: string, params?: Record<string, unknown>) => {
      calls.push([key, params ?? {}]);
      return key;
    };
    const result = formatValidationError(e('FLOW_INTERFACE_INVALID_FIELD_TYPE', { nodeId, fieldName: 'x' }), tSpy as never);
    expect(result).toContain('saveErrors.flowInterfaceInvalidFieldTypeUnknown');
    const [key, params] = calls[0]!;
    expect(key).toBe('saveErrors.flowInterfaceInvalidFieldTypeUnknown');
    expect(params['fieldName']).toBe('x');
    expect(params['value']).toBeUndefined();
    expect(params['allowed']).toBeUndefined();
  });

  it('formats INVALID_SCHEDULE with the step and the reason of svc', () => {
    const t = vi.fn((key: string) => key);
    formatValidationError(e('INVALID_SCHEDULE', { nodeId, message: 'fires every 60s' }), t as never);
    expect(t).toHaveBeenCalledWith('saveErrors.invalidSchedule', expect.objectContaining({ message: 'fires every 60s' }));
  });

  it('formats MEMORY_ON_PREM_AGENT with the name of the step (runner-003-08)', () => {
    const t = vi.fn((key: string) => key);
    formatValidationError(e('MEMORY_ON_PREM_AGENT', { nodeId, message: 'raw' }), t as never, () => 'Remember');
    expect(t).toHaveBeenCalledWith('saveErrors.memoryOnPremAgent', { nodeId: 'Remember' });
  });

  it.each([
    ['TIER_NOT_AVAILABLE', 'saveErrors.tierNotAvailable', '2.0', 'FOCUS 2.0'],
    ['TIER_NOT_AVAILABLE', 'saveErrors.tierNotAvailable', null, 'FOCUS'],
    ['TIER_STATIC_CAPABILITY_MISS', 'saveErrors.tierLacksCapability', '2.0', 'FOCUS 2.0'],
  ])('formats %s as %s with the step and the tier (%s)', (code, key, tierVersion, tier) => {
    const t = vi.fn((k: string, o?: { defaultValue?: string }) => o?.defaultValue ?? k);
    formatValidationError(e(code, { nodeId, tierKey: 'FOCUS', tierVersion, message: 'raw' }), t as never, () => 'Language Model');
    expect(t).toHaveBeenCalledWith(key, { nodeId: 'Language Model', tier });
  });

  it('formats HIDDEN_VALUE with the step and the field (svc-941-03)', () => {
    const t = vi.fn((key: string) => key);
    formatValidationError(e('HIDDEN_VALUE', { nodeId, inputName: 'url', message: 'raw' }), t as never);
    expect(t).toHaveBeenCalledWith('saveErrors.hiddenValue', { nodeId: shortNodeId, inputName: 'url', mark: '[REDACTED]' });
  });

  it('formats INVALID_SCHEDULE with the zone when it is that which does not exist (web-910-10)', () => {
    const t = vi.fn((key: string) => key);
    formatValidationError(e('INVALID_SCHEDULE', { nodeId, message: 'raw', zone: 'Mars/Olympus' }), t as never);
    expect(t).toHaveBeenCalledWith('saveErrors.invalidScheduleZone', { nodeId: expect.any(String) as string, zone: 'Mars/Olympus' });
  });

  it('formats INVALID_TIMEZONE', () => {
    const calls: [string, Record<string, unknown>][] = [];
    const tSpy = (key: string, params?: Record<string, unknown>) => {
      calls.push([key, params ?? {}]);
      return key;
    };
    const msg = formatValidationError(
      e('INVALID_TIMEZONE', { nodeId: 'n1', inputName: 'remotePath', referencedNodeId: 'now', zone: 'Mars/Olympus' }),
      tSpy as never,
    );
    expect(msg).toContain('saveErrors.invalidTimezone');
    const [, params] = calls[0]!;
    expect(params['zone']).toBe('Mars/Olympus');
  });

  it('formats INVALID_DATE_INPUT', () => {
    const calls: [string, Record<string, unknown>][] = [];
    const tSpy = (key: string, params?: Record<string, unknown>) => {
      calls.push([key, params ?? {}]);
      return key;
    };
    const msg = formatValidationError(
      e('INVALID_DATE_INPUT', { nodeId: 'n1', inputName: 'remotePath', referencedNodeId: 'trig', actualType: 'object' }),
      tSpy as never,
    );
    expect(msg).toContain('saveErrors.invalidDateInput');
    const [, params] = calls[0]!;
    expect(params['actualType']).toBe('object');
  });

  it('formats RESERVED_NODE_ID', () => {
    const msg = formatValidationError(e('RESERVED_NODE_ID', { nodeId: 'now' }), t as never);
    expect(msg.length).toBeGreaterThan(0);
    expect(msg).toContain('saveErrors.reservedNodeId');
  });

  it('EMPTY_GRAPH', () => {
    const result = formatValidationError(e('EMPTY_GRAPH', { reason: 'no_trigger' }), t as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.emptyGraph');
  });

  it('falls back to the generic message for a code not in the known union (e.g. a future shared-dto addition)', () => {
    const calls: [string, Record<string, unknown>][] = [];
    const tSpy = (key: string, params?: Record<string, unknown>) => {
      calls.push([key, params ?? {}]);
      return key;
    };
    const result = formatValidationError(e('INVALID_ERROR_POLICY', { nodeId }), tSpy as never);
    expect(result).toBeTruthy();
    expect(result).toContain('saveErrors.unknownValidationError');
    const [, params] = calls[0]!;
    expect(params['code']).toBe('INVALID_ERROR_POLICY');
  });

  it('shortId truncates IDs longer than 8 chars', () => {
    // Verify that the nodeId longer than 8 chars is truncated in the output.
    // The stub t() returns the key, and the params carry the shortened id.
    // We check via the params object — since t is a stub, we spy on it.
    const calls: [string, Record<string, unknown>][] = [];
    const tSpy = (key: string, params?: Record<string, unknown>) => {
      calls.push([key, params ?? {}]);
      return key;
    };
    formatValidationError(e('MISSING_REQUIRED_INPUT', { nodeId, inputName: 'x' }), tSpy as never);
    const [, params] = calls[0]!;
    expect(params['nodeId']).toBe(shortNodeId); // truncated to 8 chars
  });
});
