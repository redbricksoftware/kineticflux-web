import { useInfiniteQuery } from '@tanstack/react-query';
import { client } from '@/api/client';

export interface WebhookDeliveryPage {
  /** Newest first. */
  deliveries: {
    webhookDeliveryId: string;
    receivedAt: string;
    /** A `WebhookDeliveryResultENUM`, of an svc that can be newer. */
    result: string;
    /** Text of the sender. */
    eventType: string | null;
    /** Null for a moment while the run is being made. */
    flowRunId: string | null;
  }[];
  nextBefore: string | null;
  /** The requests of the last 24 hours that did not prove who sent them. */
  unverified: { result: string; count: number; lastReceivedAt: string }[];
}

const PAGE_SIZE = 10;

/** What came in at the address of a trigger, and what became of it (svc-999-01). */
export function useWebhookDeliveries(orgId: string, flowId: string, triggerId: string) {
  return useInfiniteQuery({
    queryKey: ['webhook-deliveries', orgId, flowId, triggerId],
    // Whoever opens the panel wants to know whether the event has just come.
    staleTime: 0,
    queryFn: async ({ pageParam }): Promise<WebhookDeliveryPage> => {
      const res = await client.get<WebhookDeliveryPage>(
        `/organizations/${encodeURIComponent(orgId)}/flows/${encodeURIComponent(flowId)}/triggers/${encodeURIComponent(triggerId)}/deliveries`,
        { params: { limit: PAGE_SIZE, before: pageParam } },
      );
      return res.data;
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextBefore ?? undefined,
  });
}
