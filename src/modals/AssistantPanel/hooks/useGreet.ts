import { useCallback } from 'react';
import { postGreet } from '../../../api/assist';
import { useAssistantStore } from '../../../stores/assistantStore';

/**
 * Idempotent greet trigger. Posts to /assist/greet and appends the resulting
 * assistant message. Swallows 409 (Conflict) — that means another tab already
 * greeted this conversation; the conversation reload (`useAssistConversation`)
 * will surface the existing greeting on next mount.
 *
 * web-17-F3: non-409 errors are now swallowed with a console.warn rather than
 * re-thrown into an unhandled promise rejection. The greet is best-effort (the
 * conversation reload recovers state), so no user-facing error is surfaced —
 * the warning is logged for diagnostics only.
 */
export function useGreet(orgId: string, flowId: string) {
  const appendMessage = useAssistantStore((s) => s.appendMessage);
  return useCallback(async () => {
    try {
      const m = await postGreet(orgId, flowId);
      appendMessage(m);
    } catch (e) {
      const status = (e as { response?: { status?: number } }).response?.status;
      if (status === 409) return; // another tab already greeted — conversation reload will surface it
      // Best-effort: warn for diagnostics but don't propagate — the user can
      // still type; there is no user-facing recovery action for a failed greet.
      console.warn('[useGreet] failed to auto-greet', e);
    }
  }, [orgId, flowId, appendMessage]);
}
