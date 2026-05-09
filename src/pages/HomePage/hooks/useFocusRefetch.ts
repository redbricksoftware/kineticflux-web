import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';

/**
 * Invalidates every dashboard query when the document becomes visible. Per
 * spec §2 — when the user comes back to the tab, every widget refetches
 * (in addition to its own per-widget polling cadence). React Query's own
 * `refetchOnWindowFocus` triggers a single retry; this hook explicitly
 * invalidates so cached-but-stale data shows the loading overlay too.
 */
export function useFocusRefetch(orgId: string): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!orgId) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        queryClient.invalidateQueries({ queryKey: ['dashboard', orgId] });
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [orgId, queryClient]);
}
