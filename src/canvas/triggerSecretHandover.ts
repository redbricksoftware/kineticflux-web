import type { BulkSetEntry } from './WebhookSecretCacheContext';

/**
 * Secrets of the triggers of a flow whose canvas is not open yet, by flowId. svc
 * tells them once, when it creates the flow. In memory only, until the canvas opens
 * or KEEP_MS have passed; after that the author has to rotate them.
 */
const waiting = new Map<string, BulkSetEntry[]>();
const KEEP_MS = 5 * 60_000;

/** The answer of svc, keyed by vertexId, as the cache takes it. */
function secretEntries(triggerSecrets: Record<string, Omit<BulkSetEntry, 'vertexId'>> | undefined): BulkSetEntry[] {
  return Object.entries(triggerSecrets ?? {}).map(([vertexId, { signingSecret, pollingSecret }]) => ({ vertexId, signingSecret, pollingSecret }));
}

/**
 * Hands the secrets in an answer of svc to `keep` and returns the answer without
 * them. For a `mutationFn`: what it returns stays in react-query's cache as long as
 * its page is open, and 5 minutes more (web-908-02).
 */
export function takeSecrets<T extends { triggerSecrets?: Record<string, Omit<BulkSetEntry, 'vertexId'>> }>(
  { triggerSecrets, ...rest }: T,
  keep: ((entries: BulkSetEntry[]) => void) | undefined,
): Omit<T, 'triggerSecrets'> {
  keep?.(secretEntries(triggerSecrets));
  return rest;
}

export function keepForCanvas(flowId: string, entries: BulkSetEntry[]): void {
  if (entries.length === 0) return;
  waiting.set(flowId, entries);
  setTimeout(() => {
    if (waiting.get(flowId) === entries) waiting.delete(flowId);
  }, KEEP_MS);
}

export const waitingFor = (flowId: string | undefined): BulkSetEntry[] => (flowId && waiting.get(flowId)) || [];
export const forget = (flowId: string | undefined): void => void (flowId && waiting.delete(flowId));
