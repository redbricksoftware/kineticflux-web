import { client } from '@/api/client';
import type { AssistConversationDTO, AssistMessageDTO } from '@/api/assist/types';

// Inline body type — mirrors PostMessageBody in api/assist/index.ts.
// Using an inline type avoids importing StartAssistMessageDTO from the
// shared-dto root barrel, which would crash the browser.
export interface OrgPostMessageBody {
  text?: string;
  formSubmission?: { callId: string; values: Record<string, unknown> };
}

const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export async function fetchOrgConversation(orgId: string): Promise<AssistConversationDTO> {
  const r = await client.get<AssistConversationDTO>(
    `/organizations/${orgId}/assist/conversation`,
  );
  return r.data;
}

export async function postOrgGreet(orgId: string): Promise<AssistMessageDTO> {
  const r = await client.post<AssistMessageDTO>(
    `/organizations/${orgId}/assist/greet`,
  );
  return r.data;
}

export async function postOrgReset(orgId: string): Promise<AssistConversationDTO> {
  const r = await client.post<AssistConversationDTO>(
    `/organizations/${orgId}/assist/reset`,
  );
  return r.data;
}

/**
 * Returns the SSE URL for the org-level Assist messages stream.
 *
 * Callers POST to this URL via fetchEventSource with a JSON body of type
 * OrgPostMessageBody. The URL is prefixed with VITE_API_BASE_URL so it
 * resolves against the API origin — fetchEventSource does not honor the
 * axios `client.defaults.baseURL`, so the prefix must be baked in here.
 * Mirrors the pattern in `api/assist/index.ts#messagesUrl`.
 */
export function orgMessagesUrl(orgId: string): string {
  return `${apiBase}/organizations/${orgId}/assist/messages`;
}
