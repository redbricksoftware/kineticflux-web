import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';

export interface WebhookHandshakes {
  /** Whether the trigger is still without the secret of its vendor. */
  awaitsSecret: boolean;
  /** Whether a new token is taken: until the stored secret has verified a request. An older svc has no such field. */
  takesTokens?: boolean;
  /** Newest first, each for one hour. */
  handshakes: { token: string; receivedAt: string }[];
}

export const handshakesQueryKey = (orgId: string, flowId: string, triggerId: string) => ['webhook-handshakes', orgId, flowId, triggerId] as const;

/** An older svc takes none once a secret is stored. */
export const takesTokens = (answer: WebhookHandshakes): boolean => answer.takesTokens ?? answer.awaitsSecret;

const CHECK_EVERY_MS = 5_000;

/**
 * The tokens that a vendor, or anybody else who knows the address of the trigger, sent to verify it
 * (runner-101-02). Each can be the signing secret, so they leave the cache with the last component
 * that shows them (`gcTime`).
 */
export function useWebhookHandshakes(orgId: string, flowId: string, triggerId: string, enabled: boolean) {
  return useQuery({
    queryKey: handshakesQueryKey(orgId, flowId, triggerId),
    enabled,
    gcTime: 0,
    staleTime: 0,
    refetchInterval: ({ state }) => (state.data && takesTokens(state.data) ? CHECK_EVERY_MS : false),
    queryFn: async (): Promise<WebhookHandshakes> => {
      const res = await client.get<WebhookHandshakes>(
        `/organizations/${encodeURIComponent(orgId)}/flows/${encodeURIComponent(flowId)}/triggers/${encodeURIComponent(triggerId)}/handshakes`,
      );
      return res.data;
    },
  });
}
