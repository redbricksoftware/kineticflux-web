import { createContext, ReactNode, useContext, useMemo, useState } from 'react';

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
  get(vertexId: string): TriggerCredentials | undefined;
  setSigning(vertexId: string, plaintext: string): void;
  setPolling(vertexId: string, plaintext: string): void;
  bulkSet(entries: BulkSetEntry[]): void;
}

const cacheCtx = createContext<WebhookSecretCacheApi | null>(null);

/**
 * Heap-only Map<vertexId, TriggerCredentials> scoped to the FlowsCanvasPage mount.
 * Survives navigation within the canvas but cleared on route change away from
 * the canvas. Never persisted to storage — XSS-readable storage is prohibited
 * for credentials per CLAUDE.md web rules.
 *
 * Shape change (2026-05-12): each vertex entry now holds { signing?, polling? }
 * instead of a bare string. setSigning / setPolling update each credential
 * independently without touching the other.
 */
export function WebhookSecretCacheProvider({ children }: { children: ReactNode }) {
  const [store, setStore] = useState<Map<string, TriggerCredentials>>(() => new Map());

  const api = useMemo<WebhookSecretCacheApi>(() => ({
    get(vertexId) {
      return store.get(vertexId);
    },
    setSigning(vertexId, plaintext) {
      setStore((prev) => {
        const next = new Map(prev);
        next.set(vertexId, { ...next.get(vertexId), signing: plaintext });
        return next;
      });
    },
    setPolling(vertexId, plaintext) {
      setStore((prev) => {
        const next = new Map(prev);
        next.set(vertexId, { ...next.get(vertexId), polling: plaintext });
        return next;
      });
    },
    bulkSet(entries) {
      setStore((prev) => {
        const next = new Map(prev);
        for (const entry of entries ?? []) {
          const existing = next.get(entry.vertexId) ?? {};
          const updated: TriggerCredentials = { ...existing };
          if (entry.signingSecret !== undefined) updated.signing = entry.signingSecret;
          if (entry.pollingSecret !== undefined) updated.polling = entry.pollingSecret;
          next.set(entry.vertexId, updated);
        }
        return next;
      });
    },
  }), [store]);

  return <cacheCtx.Provider value={api}>{children}</cacheCtx.Provider>;
}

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
