import { AssistMessageRoleENUM, type AssistConversationDTO, type PanelMessage } from '@/api/assist/types';
import { withDraft } from './notTaken';

/**
 * Code of a turn whose connection dropped, or that a gateway answered. svc may have
 * begun it (stored the message, started a confirmed run), so it is never sent again.
 */
export const CONNECTION_LOST = 'connection_lost';

/** svc saves what the turn did once it sees that the connection is gone. */
const SAVE_DELAY_MS = 2000;

/** Code of a message that svc has not got. Its text is in the input field again. */
const NOT_RECEIVED = 'message_not_received';

export const waitUntilSaved = () => new Promise((resolve) => setTimeout(resolve, SAVE_DELAY_MS));

const timesAsked = (messages: PanelMessage[], text: string) =>
  messages.filter((m) => m.role === AssistMessageRoleENUM.USER && m.blocks.some((b) => b.kind === 'text' && b.text === text)).length;

interface AfterLostConnection {
  id: string;
  messages: PanelMessage[];
  /** What the person typed, if svc has not got it. */
  unsent?: string;
}

/**
 * The conversation as svc has it after a lost connection, followed by the error.
 * `shown`: the messages on the screen when the turn with this `text` failed.
 */
export function afterLostConnection(
  { id, messages }: Pick<AssistConversationDTO, 'id' | 'messages'>,
  error: string,
  { text, shown }: { text?: string; shown: PanelMessage[] },
): AfterLostConnection {
  const unsent = text !== undefined && timesAsked(messages, text) < timesAsked(shown, text) ? text : undefined;
  const notice: PanelMessage = {
    id: `local-error-${Date.now()}`,
    conversationId: id,
    organizationId: '',
    role: AssistMessageRoleENUM.ASSISTANT,
    blocks: [{ kind: 'error', code: unsent === undefined ? CONNECTION_LOST : NOT_RECEIVED, message: error }],
    inputTokens: null,
    outputTokens: null,
    cacheCreationTokens: null,
    cacheReadTokens: null,
    costUsd: null,
    modelId: null,
    createdAt: new Date().toISOString(),
  };
  return { id, messages: [...messages, notice], unsent };
}

/** Shows it. What the person has typed since then stays after the text that comes back. */
export function show(
  { id, messages, unsent }: AfterLostConnection,
  store: { composerDraft: string; setComposerDraft(text: string): void; setConversation(id: string, messages: PanelMessage[]): void },
): void {
  store.setConversation(id, messages);
  if (unsent !== undefined) store.setComposerDraft(withDraft(unsent, store.composerDraft));
}
