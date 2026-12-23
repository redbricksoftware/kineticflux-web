import type { AssistConversationDTO, PanelMessage } from '@/api/assist/types';

/** A turn ends on svc some time after the browser has left it: a tool that has started is finished first. */
const ASK_AGAIN_MS = [2000, 4000, 8000, 16_000];

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Conversation = Pick<AssistConversationDTO, 'id' | 'messages'>;

/** `answerId`: the last message that the turn sent, null if none came. */
const isSaved = (messages: PanelMessage[], answerId: string | null) =>
  messages.at(-1)?.blocks.length !== 0 && (answerId === null || messages.some((m) => m.id === answerId));

/** After Stop. A message that svc never got stays on the screen. */
export function showSaved({ id, messages }: Conversation, store: { messages: PanelMessage[]; setConversation(id: string, messages: PanelMessage[]): void }): void {
  if (messages.length >= store.messages.length) store.setConversation(id, messages);
}

/**
 * Asks for the conversation until svc has saved an interrupted turn in it.
 * False if a newer turn, or another page, makes the answer irrelevant.
 */
export async function untilTurnIsSaved({ firstMs, answerId, load, isOver, onSaved }: {
  firstMs: number;
  answerId: string | null;
  load: () => Promise<Conversation>;
  isOver: () => boolean;
  onSaved: (conversation: Conversation) => void;
}): Promise<boolean> {
  for (const ms of [firstMs, ...ASK_AGAIN_MS]) {
    await wait(ms);
    if (isOver()) return false;
    const conversation = await load().catch(() => undefined);
    if (isOver()) return false;
    if (!conversation || !isSaved(conversation.messages, answerId)) continue;
    onSaved(conversation);
    return true;
  }
  return true;
}
