import { useMutation, useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';

const path = (orgId: string, step: 'status' | 'start') => `/organizations/${encodeURIComponent(orgId)}/connectors/docusign/oauth/${encodeURIComponent(step)}`;

/** Whether this deployment has an app at DocuSign, without which there is no sign-in. */
export function useDocusignOauthStatus(orgId: string) {
  return useQuery({
    queryKey: ['connectors', 'oauth-status', 'docusign', orgId],
    queryFn: async () => (await client.get<{ configured: boolean }>(path(orgId, 'status'))).data,
    staleTime: 5 * 60 * 1000,
  });
}

export function useStartDocusignOauth(orgId: string) {
  return useMutation({
    onError: shownByCaller,
    mutationFn: async () => (await client.post<{ authorizeUrl: string }>(path(orgId, 'start'))).data,
  });
}
