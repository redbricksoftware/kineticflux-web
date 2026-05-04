import { client } from '@/api/client';
import type {
  AssistConversationDTO,
  AssistMessageDTO,
  AssistFormSubmissionValues,
} from './types';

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
 */
export function messagesUrl(orgId: string, flowId: string): string {
  return `/organizations/${orgId}/flows/${flowId}/assist/messages`;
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
