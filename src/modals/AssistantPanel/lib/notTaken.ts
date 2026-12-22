import { AssistMessageRoleENUM, type PanelMessage } from '@/api/assist/types';

/** svc ends the turn with one of these before it stores what the person sent. */
const NOT_TAKEN = new Set(['turn_in_progress', 'assist_disabled', 'assist_org_not_configured', 'assist_platform_not_configured']);
/** These come in the middle of a turn too, and then name the message that they end. */
const NOT_TAKEN_AT_THE_START = new Set(['BUDGET_EXCEEDED', 'BUDGET_CHECK_UNAVAILABLE']);

/** A newer message ended the turn. What it had not saved is lost. */
export const TURN_TAKEN_OVER = 'turn_taken_over';

/** Whether this error means that svc has not kept the message or the answer, so that it has to be sent again. */
export const isNotTaken = ({ code, messageId }: { code: string; messageId: string }): boolean =>
  NOT_TAKEN.has(code) || (NOT_TAKEN_AT_THE_START.has(code) && messageId === '');

/** What comes back stands before what the person has typed since then. */
export const withDraft = (text: string, draft: string): string => [text, draft].filter(Boolean).join('\n\n');

interface Store {
  getState(): { messages: PanelMessage[]; composerDraft: string; setComposerDraft(text: string): void };
  setState(part: { messages: PanelMessage[] }): void;
}

/** Takes the message off the screen again and puts its text back into the input field. */
export function takeBack(text: string, store: Store): void {
  const { messages, composerDraft, setComposerDraft } = store.getState();
  const isIt = (m: PanelMessage) => m.role === AssistMessageRoleENUM.USER && m.blocks.some((b) => b.kind === 'text' && b.text === text);
  const at = messages.map(isIt).lastIndexOf(true);
  store.setState({ messages: messages.filter((_, i) => i !== at) });
  setComposerDraft(withDraft(text, composerDraft));
}
