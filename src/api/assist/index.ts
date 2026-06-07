import { client } from '@/api/client';
import type {
  AssistConversationDTO,
  AssistMessageDTO,
  AssistFormSubmissionValues,
  AssistUndoAvailability,
  AssistUndoResult,
} from './types';

const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export async function fetchConversation(
  orgId: string,
  flowId: string,
): Promise<AssistConversationDTO> {
  const r = await client.get<AssistConversationDTO>(
    `/organizations/${orgId}/flows/${flowId}/assist/conversation`,
  );
  return r.data;
}

export async function postGreet(
  orgId: string,
  flowId: string,
): Promise<AssistMessageDTO> {
  const r = await client.post<AssistMessageDTO>(
    `/organizations/${orgId}/flows/${flowId}/assist/greet`,
  );
  return r.data;
}

export async function postReset(
  orgId: string,
  flowId: string,
): Promise<AssistConversationDTO> {
  const r = await client.post<AssistConversationDTO>(
    `/organizations/${orgId}/flows/${flowId}/assist/reset`,
  );
  return r.data;
}

export interface PostMessageBody {
  text?: string;
  formSubmission?: { callId: string; values: AssistFormSubmissionValues };
}

/**
 * Returns the SSE URL — caller passes this to fetchEventSource. The body MUST
 * be POST'd as JSON; fetchEventSource supports POST natively.
 *
 * The returned URL is prefixed with `VITE_API_BASE_URL` so it resolves against
 * the API origin (absolute when the env var is set, otherwise same-origin
 * relative). `fetchEventSource` does not honor the axios `client.defaults.baseURL`
 * — it resolves bare paths against `window.origin` — so the prefix must be
 * baked into the URL here. Mirrors the pattern in `useRunEvents.ts`.
 */
export function messagesUrl(orgId: string, flowId: string): string {
  return `${apiBase}/organizations/${orgId}/flows/${flowId}/assist/messages`;
}

export async function postSecretFromForm(
  orgId: string,
  flowId: string,
  body: {
    messageId: string;
    callId: string;
    fieldName: string;
    secretValue: string;
    displayName?: string;
  },
): Promise<{ variableName: string }> {
  const r = await client.post<{ variableName: string }>(
    `/organizations/${orgId}/flows/${flowId}/assist/secrets/from-form`,
    body,
  );
  return r.data;
}

export async function fetchUndoAvailability(
  orgId: string,
  flowId: string,
): Promise<AssistUndoAvailability> {
  const r = await client.get<AssistUndoAvailability>(
    `/organizations/${orgId}/flows/${flowId}/assist/undo`,
  );
  return r.data;
}

export async function postUndo(
  orgId: string,
  flowId: string,
): Promise<AssistUndoResult> {
  const r = await client.post<AssistUndoResult>(
    `/organizations/${orgId}/flows/${flowId}/assist/undo`,
  );
  return r.data;
}
