import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';

/** An app a person allowed to use an MCP server in their name (D18). */
export interface ConnectedApp {
  consentGrantId: string;
  /** What the app called itself when it registered. Nobody verified it. */
  clientName: string;
  organizationName: string;
  serverName: string;
  scopes: string[];
  grantedAt: string;
  user: { userId: string; emailOrUserName: string; name: string };
}

export const CONNECTED_APPS_PAGE_SIZE = 20;

/** With an organization: what its members connected. Without: what the signed-in user connected anywhere. */
const pathOf = (orgId: string | undefined) => (orgId ? `/organizations/${orgId}/connected-apps` : '/oauth/connected-apps');

export function useConnectedApps(orgId: string | undefined, page: number) {
  return useQuery({
    queryKey: ['connected-apps', orgId ?? 'own', page],
    queryFn: async () =>
      (
        await client.get<{ items: ConnectedApp[]; total: number }>(pathOf(orgId), {
          params: { limit: CONNECTED_APPS_PAGE_SIZE, offset: (page - 1) * CONNECTED_APPS_PAGE_SIZE },
        })
      ).data,
    placeholderData: keepPreviousData,
  });
}

export function useDisconnectApp(orgId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (consentGrantId: string) => {
      await client.delete(`${pathOf(orgId)}/${consentGrantId}`);
    },
    // Both lists: an administrator's own connection is in each. Also after an
    // error, because a 404 means that the row is out of date.
    onSettled: () => qc.invalidateQueries({ queryKey: ['connected-apps'] }),
  });
}
