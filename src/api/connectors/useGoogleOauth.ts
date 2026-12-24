import { useMutation, useQuery } from '@tanstack/react-query';
import { shownByCaller } from '@/api/shownByCaller';
import { getGoogleOauthStatus, startGoogleOauth } from './index';

/**
 * Polls the deployment-config status for Google OAuth. Drives whether the
 * "Sign in with Google" button is shown. Returns `{ configured: false }` for
 * deployments that haven't set GOOGLE_CLIENT_ID/SECRET — the form falls
 * back to the BYO JSON-paste 3-field input.
 *
 * 5-minute stale time — the answer rarely changes within a session.
 */
export function useGoogleOauthStatus(orgId: string, enabled = true) {
  return useQuery({
    queryKey: ['connectors', 'oauth-status', 'google', orgId],
    queryFn: () => getGoogleOauthStatus(orgId),
    staleTime: 5 * 60 * 1000,
    enabled,
  });
}

export function useStartGoogleOauth(orgId: string) {
  return useMutation({
    onError: shownByCaller,
    mutationFn: (renews?: string) => startGoogleOauth(orgId, renews),
  });
}
