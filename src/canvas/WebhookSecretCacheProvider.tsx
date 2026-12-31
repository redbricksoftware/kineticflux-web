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
function keyOf(vertexId: string, kind: 'signing' | 'polling'): string {
  return `${vertexId}:${kind}`;
}

export function WebhookSecretCacheProvider({ flowId, children }: { flowId?: string; children: ReactNode }) {
  const [store, setStore] = useState<Map<string, TriggerCredentials>>(() => withEntries(new Map(), waitingFor(flowId)));
  const [seen, setSeen] = useState<Set<string>>(() => new Set());
  // Not in the initializer, which React runs twice in development.
  useEffect(() => forget(flowId), [flowId]);

  const hasUnseen = useMemo(() => {
    for (const [vertexId, creds] of store.entries()) {
      if (creds.signing !== undefined && !seen.has(keyOf(vertexId, 'signing'))) return true;
      if (creds.polling !== undefined && !seen.has(keyOf(vertexId, 'polling'))) return true;
    }
    return false;
  }, [store, seen]);

  // Shown once, and only while a secret has been neither shown nor copied.
  useUnsavedWork(hasUnseen);

  const api = useMemo<WebhookSecretCacheApi>(() => ({
    hasAny: hasUnseen,
    get(vertexId) {
      return store.get(vertexId);
    },
    setSigning(vertexId, plaintext) {
      setStore((prev) => {
        const next = new Map(prev);
        next.set(vertexId, { ...next.get(vertexId), signing: plaintext });
        return next;
      });
      setSeen((prev) => {
        if (!prev.has(keyOf(vertexId, 'signing'))) return prev;
        const next = new Set(prev);
        next.delete(keyOf(vertexId, 'signing'));
        return next;
      });
    },
    setPolling(vertexId, plaintext) {
      setStore((prev) => {
        const next = new Map(prev);
        next.set(vertexId, { ...next.get(vertexId), polling: plaintext });
        return next;
      });
      setSeen((prev) => {
        if (!prev.has(keyOf(vertexId, 'polling'))) return prev;
        const next = new Set(prev);
        next.delete(keyOf(vertexId, 'polling'));
        return next;
      });
    },
    markSeen(vertexId, kind) {
      const k = keyOf(vertexId, kind);
      setSeen((prev) => {
        if (prev.has(k)) return prev;
        const next = new Set(prev);
        next.add(k);
        return next;
      });
    },
    bulkSet(entries) {
      const list = entries ?? [];
      setStore((prev) => withEntries(prev, list));
      setSeen((prev) => {
        let next: Set<string> | null = null;
        for (const { vertexId, signingSecret, pollingSecret } of list) {
          if (signingSecret !== undefined && prev.has(keyOf(vertexId, 'signing'))) {
            next ??= new Set(prev);
            next.delete(keyOf(vertexId, 'signing'));
          }
          if (pollingSecret !== undefined && prev.has(keyOf(vertexId, 'polling'))) {
            next ??= new Set(prev);
            next.delete(keyOf(vertexId, 'polling'));
          }
        }
        return next ?? prev;
      });
    },
  }), [store, hasUnseen]);

  return <cacheCtx.Provider value={api}>{children}</cacheCtx.Provider>;
}
