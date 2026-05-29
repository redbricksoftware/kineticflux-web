import type { ValidationError } from '@kineticflux/shared-dto/validators/types';

function shortId(id: string): string {
  return id.length > 8 ? id.slice(0, 8) : id;
}

export function formatValidationError(e: ValidationError): string {
  switch (e.code) {
    case 'MISSING_REQUIRED_INPUT':
      return `node ${shortId(e.nodeId)}: '${e.inputName}' is required`;
    case 'INVALID_COMPONENT_CONFIG':
      return `node ${shortId(e.nodeId)} (${e.componentId}): ${e.field} — ${e.message}`;
    case 'UNKNOWN_INPUT':
      return `node ${shortId(e.nodeId)}: unknown input '${e.inputName}'`;
    case 'UNKNOWN_COMPONENT_ID':
      return `node ${shortId(e.nodeId)}: unknown component '${e.componentId}'`;
    case 'INVALID_ENUM_VALUE':
      return `node ${shortId(e.nodeId)}: '${e.inputName}'='${e.value}' must be one of [${e.allowed.join(', ')}]`;
    case 'INVALID_TYPE':
      return `node ${shortId(e.nodeId)}: '${e.inputName}' must be ${e.expected}`;
    case 'EDGE_DANGLING_SOURCE':
      return `edge ${shortId(e.edgeId)}: missing source ${shortId(e.nodeId)}`;
    case 'EDGE_DANGLING_TARGET':
      return `edge ${shortId(e.edgeId)}: missing target ${shortId(e.nodeId)}`;
    case 'DUPLICATE_NODE_ID':
      return `duplicate node ${shortId(e.nodeId)}`;
    case 'DUPLICATE_EDGE_ID':
      return `duplicate edge ${shortId(e.edgeId)}`;
    case 'CYCLE_DETECTED':
      return `cycle: ${e.nodeIds.map(shortId).join(' → ')}`;
    case 'UNKNOWN_OUTPUT_HANDLE':
      return `edge ${shortId(e.edgeId)}: no output '${e.sourceHandle}' on node ${shortId(e.sourceNodeId)}`;
    case 'UNKNOWN_INPUT_HANDLE':
      return `edge ${shortId(e.edgeId)}: no input '${e.targetHandle}' on node ${shortId(e.targetNodeId)}`;
    case 'INPUT_TYPE_INCOMPATIBLE':
      return `edge ${shortId(e.edgeId)}: input '${e.targetHandle}' on node ${shortId(e.targetNodeId)} is not connectable`;
    case 'HANDLE_TYPE_MISMATCH':
      return `edge ${shortId(e.edgeId)}: ${e.sourceHandleType} → [${e.targetAccepts.join(', ')}]`;
    case 'SECRET_REF_NOT_FOUND':
      return `node ${shortId(e.nodeId)}: secret '${shortId(e.secretRefId)}' not found`;
    case 'SECRET_REF_WRONG_ORG':
      return `node ${shortId(e.nodeId)}: secret '${shortId(e.secretRefId)}' wrong org`;
    case 'SECRET_REF_INACTIVE':
      return `node ${shortId(e.nodeId)}: secret '${shortId(e.secretRefId)}' inactive`;
    case 'SECRET_VAULT_MISSING':
      return `node ${shortId(e.nodeId)}: vault missing for secret '${shortId(e.secretRefId)}'`;
    case 'TEMPLATE_PARSE_ERROR':
      return `node ${shortId(e.nodeId)}: '${e.inputName}' template parse error at ${e.offset}: ${e.message}`;
    case 'TEMPLATE_UNKNOWN_NODE_REF':
      return `node ${shortId(e.nodeId)}: '${e.inputName}' references unknown node ${shortId(e.referencedNodeId)}`;
    case 'TEMPLATE_UNREACHABLE_NODE':
      return `node ${shortId(e.nodeId)}: '${e.inputName}' references unreachable node ${shortId(e.referencedNodeId)}`;
    case 'TEMPLATE_UNKNOWN_PATH':
      return `node ${shortId(e.nodeId)}: '${e.inputName}' path '${e.path}' not found on node ${shortId(e.referencedNodeId)}`;
    case 'TEMPLATE_DATA_JSON_INVALID':
      return `node ${shortId(e.nodeId)}: '${e.inputName}' invalid JSON — ${e.message}`;
    case 'TEMPLATE_PATH_UNRESOLVED':
      return `node ${shortId(e.nodeId)}: '${e.inputName}' path '${e.path}' on node ${shortId(e.referencedNodeId)} did not resolve`;
    case 'TEMPLATE_OBJECT_IN_STRING':
      return `node ${shortId(e.nodeId)}: '${e.inputName}' path '${e.path}' on node ${shortId(e.referencedNodeId)} is ${e.actualType}, not a string`;
    case 'TEMPLATE_JSON_PARSE_AFTER_RESOLVE':
      return `node ${shortId(e.nodeId)}: '${e.inputName}' invalid JSON after resolve — ${e.message}`;
    case 'TEMPLATE_LOOP_REF_OUTSIDE_BODY':
      return `node ${shortId(e.nodeId)}: '${e.inputName}' loop reference used outside a loop body`;
    case 'TEMPLATE_LOOP_PARENT_OVERFLOW':
      return `node ${shortId(e.nodeId)}: '${e.inputName}' loop parent depth ${e.parentCount} exceeds nesting depth ${e.nestingDepth}`;
    case 'TEMPLATE_LOOP_UNKNOWN_FIELD':
      return `node ${shortId(e.nodeId)}: '${e.inputName}' unknown loop field '${e.fieldName}'`;
    case 'EMPTY_GRAPH':
      return `flow has no runnable nodes (${e.reason})`;
  }
}
