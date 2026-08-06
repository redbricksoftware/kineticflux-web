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
// Local bindings (the `export type` blocks above only re-export these; the
// panel types below need them in local scope).
import type { AssistMessageBlock } from '@kineticflux/shared-dto/assist/assist-message-block.dto';
import type { AssistMessageDTO } from '@kineticflux/shared-dto/assist/assist-message.dto';

// Web-local block type that extends shared-dto's AssistMessageBlock with the
// live-only variants the server streams but never persists:
//
//  - `trigger-secret` carries the plaintext signing secret. On reload the
//    server sends the plaintext-free `trigger-secret-delivered` block instead.
//  - `warning` is a non-fatal advisory from a `warning` stream frame. There is
//    no persisted counterpart — a reloaded conversation simply won't show it.
export type PanelBlock =
  | AssistMessageBlock
  | { kind: 'trigger-secret'; vertexId: string; componentId: string; signingSecret: string }
  | { kind: 'warning'; code: string; message: string };

/**
 * Web-local view of an assist message. Identical to the server DTO except that
 * `blocks` is widened to `PanelBlock`, so the live-only variants above are
 * representable in the panel stores WITHOUT a cast. The `trigger-secret` block
 * carries a live signing secret; a cast there silently disabled the shape
 * checking that keeps that field from drifting.
 *
 * Server payloads (`AssistMessageDTO`) assign to this directly — the block
 * union is a superset.
 */
export type PanelMessage = Omit<AssistMessageDTO, 'blocks'> & { blocks: PanelBlock[] };

export interface AssistUndoAvailability {
  available: boolean;
  messageId?: string;
  preGraph?: FlowGraph;
  currentGraph?: FlowGraph;
}

export interface AssistUndoResult {
  revertedGraph: FlowGraph;
}
