import { AssistMessageRoleENUM, type AssistConversationDTO, type PanelMessage } from '@/api/assist/types';

/**
 * Code of a turn whose connection dropped, or that a gateway answered. svc may have
 * begun it (stored the message, started a confirmed run), so it is never sent again.
 */
export const CONNECTION_LOST = 'connection_lost';

/** svc saves what the turn did once it sees that the connection is gone. */
const SAVE_DELAY_MS = 2000;

/** The conversation as svc has it after a lost connection, followed by the error. */
export async function messagesAfterLostConnection(
  load: () => Promise<AssistConversationDTO>,
  error: string,
): Promise<{ id: string; messages: PanelMessage[] }> {
  await new Promise((resolve) => setTimeout(resolve, SAVE_DELAY_MS));
  const { id, messages } = await load();
  const notice: PanelMessage = {
    id: `local-error-${Date.now()}`,
    conversationId: id,
    organizationId: '',
    role: AssistMessageRoleENUM.ASSISTANT,
    blocks: [{ kind: 'error', code: CONNECTION_LOST, message: error }],
    inputTokens: null,
    outputTokens: null,
    cacheCreationTokens: null,
    cacheReadTokens: null,
    costUsd: null,
    modelId: null,
    createdAt: new Date().toISOString(),
  };
  return { id, messages: [...messages, notice] };
}
