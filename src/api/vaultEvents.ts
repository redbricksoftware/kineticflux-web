import { useEffect, useRef } from 'react';
import { useAuthStore } from '@/auth/authStore';

const API_BASE = import.meta.env.VITE_API_URL ?? '';

export interface VaultSSEEvent {
  type: string;
  operationId?: string;
  timestamp: string;
  [key: string]: unknown;
}

export type VaultEventHandler = (event: VaultSSEEvent) => void;

export function useVaultEventSource(
  orgId: string,
  enabled: boolean,
  onEvent: VaultEventHandler,
) {
  const accessToken = useAuthStore((s) => s.accessToken);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    if (!enabled || !orgId || !accessToken) return;

    const url = `${API_BASE}/organizations/${orgId}/vault/events`;
    const es = new EventSource(url, { withCredentials: true });

    const eventTypes = [
      'rotation.started', 'rotation.progress', 'rotation.completed', 'rotation.failed',
      'migration.started', 'migration.progress', 'migration.completed', 'migration.failed',
      'vault.locked', 'vault.unlocked', 'shares.replaced',
    ];

    for (const type of eventTypes) {
      es.addEventListener(type, (e: MessageEvent) => {
        try {
          const data = JSON.parse(e.data) as VaultSSEEvent;
          onEventRef.current({ ...data, type });
        } catch { /* ignore malformed events */ }
      });
    }

    return () => { es.close(); };
  }, [orgId, enabled, accessToken]);
}
