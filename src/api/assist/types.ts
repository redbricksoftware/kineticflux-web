// All assist DTO types are imported from per-file subpaths to avoid pulling
// the shared-dto root barrel (which transitively loads NestJS into the browser).
export type { AssistConversationDTO } from '@kineticflux/shared-dto/assist/assist-conversation.dto';
export type { AssistMessageDTO } from '@kineticflux/shared-dto/assist/assist-message.dto';
export type {
  AssistMessageBlock,
  AssistFormDescriptor,
  AssistFormField,
  AssistFormSubmissionValues,
  AssistFormSubmissionValue,
  AssistConfirmationBlock,
  AssistConfirmationSubmission,
} from '@kineticflux/shared-dto/assist/assist-message-block.dto';
export type { AssistStreamEvent } from '@kineticflux/shared-dto/assist/assist-stream-event.dto';
export { AssistMessageRoleENUM } from '@kineticflux/shared-dto/assist/assist-message-role.enum';
export { AssistToolNameENUM } from '@kineticflux/shared-dto/assist/assist-tool-name.enum';

import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';

export interface AssistUndoAvailability {
  available: boolean;
  messageId?: string;
  preGraph?: FlowGraph;
  currentGraph?: FlowGraph;
}

export interface AssistUndoResult {
  revertedGraph: FlowGraph;
}
