import { useMutation, useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';

// No shared-dto DTO exists for the OAuth 2.1 consent surface yet (svc program
// C, Task 10) — defined locally per the fixed contract in the task brief.
export interface ConsentRequestDTO {
  /** What the application calls itself. Anybody can register one, under any name. */
  clientName: string;
  /** Where the access goes: a host, or a scheme (`myapp://…`, `myapp:`) for an installed app. An older svc does not send it. */
  redirectHost?: string;
  /** False when the application registered itself. */
  clientVerified?: boolean;
  organizationName: string;
  serverName: string;
  serverSlug: string;
  scopes: string[];
  eligible: boolean;
  autoApprovable: boolean;
}

export interface ConsentDecisionResponseDTO {
  redirectTo: string;
}

export const consentRequestKey = (ticket: string) => ['oauth', 'consent-request', ticket] as const;

export function useConsentRequest(ticket: string) {
  return useQuery({
    queryKey: consentRequestKey(ticket),
    enabled: !!ticket,
    queryFn: async (): Promise<ConsentRequestDTO> => {
      const res = await client.get<ConsentRequestDTO>(`/oauth/consent-requests/${encodeURIComponent(ticket)}`);
      return res.data;
    },
  });
}

export function useApproveConsentRequest(ticket: string) {
  return useMutation({
    onError: shownByCaller,
    mutationFn: async (): Promise<ConsentDecisionResponseDTO> => {
      const res = await client.post<ConsentDecisionResponseDTO>(`/oauth/consent-requests/${encodeURIComponent(ticket)}/approve`);
      return res.data;
    },
  });
}

export function useDenyConsentRequest(ticket: string) {
  return useMutation({
    onError: shownByCaller,
    mutationFn: async (): Promise<ConsentDecisionResponseDTO> => {
      const res = await client.post<ConsentDecisionResponseDTO>(`/oauth/consent-requests/${encodeURIComponent(ticket)}/deny`);
      return res.data;
    },
  });
}
