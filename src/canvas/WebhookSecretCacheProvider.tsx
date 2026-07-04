import type { ReactNode} from 'react';
import { useMemo, useState } from 'react';
import {
  cacheCtx,
  type TriggerCredentials,
  type WebhookSecretCacheApi,
} from './WebhookSecretCacheContext';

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
