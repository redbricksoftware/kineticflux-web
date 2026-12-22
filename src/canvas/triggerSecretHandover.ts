import type { BulkSetEntry } from './WebhookSecretCacheContext';

/**
 * Secrets of the triggers of a flow whose canvas is not open yet, by flowId. svc
 * tells them once, when it creates the flow. In memory only, until the canvas opens.
 */
const waiting = new Map<string, BulkSetEntry[]>();

/** The answer of svc, keyed by vertexId, as the cache takes it. */
export function secretEntries(triggerSecrets: Record<string, Omit<BulkSetEntry, 'vertexId'>> | undefined): BulkSetEntry[] {
  return Object.entries(triggerSecrets ?? {}).map(([vertexId, { signingSecret, pollingSecret }]) => ({ vertexId, signingSecret, pollingSecret }));
}

export function keepForCanvas(flowId: string, entries: BulkSetEntry[]): void {
  if (entries.length > 0) waiting.set(flowId, entries);
}

export const waitingFor = (flowId: string | undefined): BulkSetEntry[] => (flowId && waiting.get(flowId)) || [];
export const forget = (flowId: string | undefined): void => void (flowId && waiting.delete(flowId));
