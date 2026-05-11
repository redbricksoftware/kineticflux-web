import { createContext, useContext, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

export interface WebhookSecretCacheApi {
  get(vertexId: string): string | undefined;
  has(vertexId: string): boolean;
  set(vertexId: string, secret: string): void;
  bulkSet(entries: Record<string, string>): void;
}

const cacheCtx = createContext<WebhookSecretCacheApi | null>(null);

/**
 * Heap-only Map<vertexId, plaintextSecret> scoped to the FlowsCanvasPage mount.
 * Survives navigation within the canvas but cleared on route change away from
 * the canvas. Never persisted to storage — XSS-readable storage is prohibited
 * for credentials per CLAUDE.md web rules.
 */
export function WebhookSecretCacheProvider({ children }: { children: ReactNode }) {
  const mapRef = useRef(new Map<string, string>());
  const [version, setVersion] = useState(0);
  const api = useMemo<WebhookSecretCacheApi>(() => ({
    get: (id) => {
      void version;
      return mapRef.current.get(id);
    },
    has: (id) => {
      void version;
      return mapRef.current.has(id);
    },
    set: (id, secret) => {
      mapRef.current.set(id, secret);
      setVersion((v) => v + 1);
    },
    bulkSet: (entries) => {
      for (const [id, secret] of Object.entries(entries)) {
        mapRef.current.set(id, secret);
      }
      setVersion((v) => v + 1);
    },
  }), [version]);
  return <cacheCtx.Provider value={api}>{children}</cacheCtx.Provider>;
}

export function useWebhookSecretCache(): WebhookSecretCacheApi {
  const v = useContext(cacheCtx);
  if (!v) throw new Error('useWebhookSecretCache must be used inside <WebhookSecretCacheProvider>');
  return v;
}

export function useWebhookSecret(vertexId: string): string | undefined {
  const v = useContext(cacheCtx);
  return v?.get(vertexId);
}

/**
 * Non-throwing accessor: returns null when the provider isn't mounted.
 * Used by hooks that may be called outside the canvas (e.g. useUpdateFlow
 * may be invoked from a non-canvas screen — tests, future use).
 */
export function useWebhookSecretCacheOptional(): WebhookSecretCacheApi | null {
  return useContext(cacheCtx);
}
