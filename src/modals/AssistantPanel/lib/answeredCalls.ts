import type { PanelMessage } from '@/api/assist/types';

/**
 * The questions (forms and confirmations) that already have an answer: a submission or
 * a tool result in ANOTHER message. svc also notes every secret it saves for a form in
 * the message of the form itself, before the form is sent; that is no answer.
 */
export function answeredCalls(messages: PanelMessage[]): ReadonlySet<string> {
  const askedIn = new Map<string, string>();
  const answered = new Set<string>();
  for (const m of messages) {
    for (const b of m.blocks) {
      if (b.kind === 'form-prompt' || b.kind === 'confirmation-required') askedIn.set(b.callId, m.id);
      else if ((b.kind === 'form-submission' || b.kind === 'tool-result') && askedIn.get(b.callId) !== m.id) answered.add(b.callId);
    }
  }
  return answered;
}
