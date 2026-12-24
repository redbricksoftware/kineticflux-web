import { useMutation, useQuery } from '@tanstack/react-query';
import { shownByCaller } from '@/api/shownByCaller';
import { getZendeskOauthStatus, startZendeskOauth } from './index';

/**
 * Polls the deployment-config status for Zendesk OAuth. Drives whether the
 * "Connect with Zendesk" button is shown. Returns `{ configured: false }` for
 * deployments that haven't set ZENDESK_OAUTH_CLIENT_ID/SECRET.
 *
 * 5-minute stale time — the answer rarely changes within a session.
 */
export function useZendeskOauthStatus(orgId: string, enabled = true) {
  return useQuery({
    queryKey: ['connectors', 'oauth-status', 'zendesk', orgId],
    queryFn: () => getZendeskOauthStatus(orgId),
    staleTime: 5 * 60 * 1000,
    enabled,
  });
}

export function useZendeskOauthStart(orgId: string) {
  return useMutation({
    onError: shownByCaller,
    mutationFn: ({ subdomain, renews }: { subdomain: string; renews?: string }) => startZendeskOauth(orgId, subdomain, renews),
  });
}
