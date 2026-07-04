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
export type { AssistConversationSummaryDTO } from '@kineticflux/shared-dto/assist/assist-conversation-summary.dto';

import type { AssistConversationSummaryDTO } from '@kineticflux/shared-dto/assist/assist-conversation-summary.dto';
export interface ListOrgAssistConversationsResponse {
  items: AssistConversationSummaryDTO[];
  nextCursor: string | null;
}

import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';
// Local binding (the line-6 `export type` only re-exports it; PanelBlock below
// needs AssistMessageBlock in local scope).
import type { AssistMessageBlock } from '@kineticflux/shared-dto/assist/assist-message-block.dto';

// Web-local block type that extends shared-dto's AssistMessageBlock with the
// live-only `trigger-secret` variant (which carries the plaintext signing
// secret). This variant is NEVER persisted — on reload the server sends the
// plaintext-free `trigger-secret-delivered` block from shared-dto instead.
export type PanelBlock =
  | AssistMessageBlock
  | { kind: 'trigger-secret'; vertexId: string; componentId: string; signingSecret: string };

export interface AssistUndoAvailability {
  available: boolean;
  messageId?: string;
  preGraph?: FlowGraph;
  currentGraph?: FlowGraph;
}

export interface AssistUndoResult {
  revertedGraph: FlowGraph;
}
