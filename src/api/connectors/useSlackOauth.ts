import { useMutation, useQuery } from '@tanstack/react-query';
import { shownByCaller } from '@/api/shownByCaller';
import { getSlackOauthStatus, startSlackOauth } from './index';

/**
 * Polls the deployment-config status for Slack OAuth. Drives whether the
 * "Connect with Slack" button is shown. Returns `{ configured: false }` for
 * deployments that haven't set SLACK_CLIENT_ID/SECRET.
 *
 * 5-minute stale time — the answer rarely changes within a session.
 */
export function useSlackOauthStatus(orgId: string, enabled = true) {
  return useQuery({
    queryKey: ['connectors', 'oauth-status', 'slack', orgId],
    queryFn: () => getSlackOauthStatus(orgId),
    staleTime: 5 * 60 * 1000,
    enabled,
  });
}

export function useStartSlackOauth(orgId: string) {
  return useMutation({
    onError: shownByCaller,
    mutationFn: (renews?: string) => startSlackOauth(orgId, renews),
  });
}
