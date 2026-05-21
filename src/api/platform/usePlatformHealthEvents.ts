import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { platformHealthQueryKey } from './usePlatformHealth';
import { useAuthenticatedSSE, type SSEStatus } from '../sse/useAuthenticatedSSE';

// Derives the SSE base from the same VITE_API_BASE_URL that apiClient uses.
// In dev (no VITE_API_BASE_URL set) this is '' and the Vite proxy handles
// the /platform/* path. In prod it will be the full API origin.
const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export type HealthStreamStatus = SSEStatus;

export function usePlatformHealthEvents(): { connected: boolean; status: HealthStreamStatus } {
  const qc = useQueryClient();
  const base = API_BASE ? API_BASE.replace(/\/$/, '') : window.location.origin;
  const url = new URL('/platform/health/events', base).toString();

  const onEvent = useCallback(
    (name: string) => {
      if (name === 'transition') {
        void qc.invalidateQueries({ queryKey: platformHealthQueryKey });
      }
    },
    [qc],
  );

  const { status } = useAuthenticatedSSE({ url, onEvent });
  return { connected: status === 'connected', status };
}
