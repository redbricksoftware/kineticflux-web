import { createContext, useContext } from 'react';

export interface TriggerCredentials {
  signing?: string;
  polling?: string;
}

export interface BulkSetEntry {
  vertexId: string;
  signingSecret?: string;
  pollingSecret?: string;
}

export interface WebhookSecretCacheApi {
  /** Whether there is an unseen/uncopied secret here that is lost when the canvas is left. */
  hasAny: boolean;
  get(vertexId: string): TriggerCredentials | undefined;
  setSigning(vertexId: string, plaintext: string): void;
  setPolling(vertexId: string, plaintext: string): void;
  markSeen(vertexId: string, kind: 'signing' | 'polling'): void;
  bulkSet(entries: BulkSetEntry[]): void;
}

// Exported so WebhookSecretCacheProvider (kept in a separate file so this module
// stays component-free for fast refresh) can supply the context value.
export const cacheCtx = createContext<WebhookSecretCacheApi | null>(null);

export function useWebhookSecretCache(): WebhookSecretCacheApi {
  const v = useContext(cacheCtx);
  if (!v) throw new Error('useWebhookSecretCache must be used inside <WebhookSecretCacheProvider>');
  return v;
}

/**
 * Non-throwing accessor: returns null when the provider isn't mounted.
 * Used by hooks that may be called outside the canvas (e.g. useUpdateFlow
 * may be invoked from a non-canvas screen — tests, future use).
 */
export function useWebhookSecretCacheOptional(): WebhookSecretCacheApi | null {
  return useContext(cacheCtx);
}

/**
 * Convenience hook that returns only the signing-side plaintext for a vertex.
 * Preserves the existing behavior of useWebhookSecret (which previously returned
 * a bare string from the single-value cache).
 */
export function useWebhookSecret(vertexId: string | null | undefined): string | undefined {
  const ctx = useWebhookSecretCacheOptional();
  if (!ctx || !vertexId) return undefined;
  return ctx.get(vertexId)?.signing;
}

/**
 * Companion hook for the polling key input.
 */
export function useWebhookPollingKey(vertexId: string | null | undefined): string | undefined {
  const ctx = useWebhookSecretCacheOptional();
  if (!ctx || !vertexId) return undefined;
  return ctx.get(vertexId)?.polling;
}
