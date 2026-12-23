import { useAssistAvailabilityQuery, type AssistAvailability } from '@/api/assistConfig';

/**
 * Whether Assist can be used. `mine`: for a conversation, where a personal key counts too.
 * `org`: for what svc runs on the key of the organization or the platform only, which is
 * help with one step and automatic diagnosis.
 */
export function useAssistAvailability(orgId: string | undefined, purpose: 'mine' | 'org' = 'mine'): AssistAvailability {
  const { data } = useAssistAvailabilityQuery(orgId);
  return data?.[purpose] ?? { available: false, reason: null };
}
