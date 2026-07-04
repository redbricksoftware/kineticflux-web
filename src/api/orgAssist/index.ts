import { client } from '@/api/client';
import type { AssistConversationDTO, ListOrgAssistConversationsResponse } from '@/api/assist/types';

// Inline body type — mirrors PostMessageBody in api/assist/index.ts.
// Using an inline type avoids importing StartAssistMessageDTO from the
// shared-dto root barrel, which would crash the browser.
export interface OrgPostMessageBody {
  text?: string;
  formSubmission?: { callId: string; values: Record<string, unknown> };
  conversationId?: string;
}

const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export async function fetchOrgConversations(orgId: string, cursor?: string): Promise<ListOrgAssistConversationsResponse> {
  const r = await client.get<ListOrgAssistConversationsResponse>(`/organizations/${orgId}/assist/conversations`, {
    params: cursor ? { cursor } : undefined,
  });
  return r.data;
}

export async function fetchOrgConversationById(orgId: string, conversationId: string): Promise<AssistConversationDTO> {
  const r = await client.get<AssistConversationDTO>(`/organizations/${orgId}/assist/conversations/${conversationId}`);
  return r.data;
}

export async function deleteOrgConversation(orgId: string, conversationId: string): Promise<void> {
  await client.delete(`/organizations/${orgId}/assist/conversations/${conversationId}`);
}

/**
 * Returns the SSE URL for the org-level Assist messages stream. (Unchanged —
 * fetchEventSource does not honor axios baseURL, so the prefix is baked in.)
 */
export function orgMessagesUrl(orgId: string): string {
  return `${apiBase}/organizations/${orgId}/assist/messages`;
}
