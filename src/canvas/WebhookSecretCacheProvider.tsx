import type { ReactNode} from 'react';
import { useEffect, useMemo, useState } from 'react';
import { useUnsavedWork } from '@/lib/unsavedWork';
import { forget, waitingFor } from './triggerSecretHandover';
import {
  cacheCtx,
  type BulkSetEntry,
  type TriggerCredentials,
  type WebhookSecretCacheApi,
} from './WebhookSecretCacheContext';

function withEntries(prev: Map<string, TriggerCredentials>, entries: BulkSetEntry[]): Map<string, TriggerCredentials> {
  const next = new Map(prev);
  for (const { vertexId, signingSecret, pollingSecret } of entries) {
    next.set(vertexId, {
      ...next.get(vertexId),
      ...(signingSecret !== undefined && { signing: signingSecret }),
      ...(pollingSecret !== undefined && { polling: pollingSecret }),
    });
  }
  return next;
}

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
export function WebhookSecretCacheProvider({ flowId, children }: { flowId?: string; children: ReactNode }) {
  const [store, setStore] = useState<Map<string, TriggerCredentials>>(() => withEntries(new Map(), waitingFor(flowId)));
  // Not in the initializer, which React runs twice in development.
  useEffect(() => forget(flowId), [flowId]);

  // Shown once, and only in the panels of the canvas.
  useUnsavedWork(store.size > 0);

  const api = useMemo<WebhookSecretCacheApi>(() => ({
    hasAny: store.size > 0,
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
      setStore((prev) => withEntries(prev, entries ?? []));
    },
  }), [store]);

  return <cacheCtx.Provider value={api}>{children}</cacheCtx.Provider>;
}
