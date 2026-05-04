import { useCallback } from 'react';
import { postGreet } from '../../../api/assist';
import { useAssistantStore } from '../../../stores/assistantStore';

/**
 * Idempotent greet trigger. Posts to /assist/greet and appends the resulting
 * assistant message. Swallows 409 (Conflict) — that means another tab already
 * greeted this conversation; the conversation reload (`useAssistConversation`)
 * will surface the existing greeting on next mount.
 */
export function useGreet(orgId: string, flowId: string) {
  const appendMessage = useAssistantStore((s) => s.appendMessage);
  return useCallback(async () => {
    try {
      const m = await postGreet(orgId, flowId);
      appendMessage(m);
    } catch (e) {
      const status = (e as { response?: { status?: number } }).response?.status;
      if (status !== 409) throw e;
    }
  }, [orgId, flowId, appendMessage]);
}
