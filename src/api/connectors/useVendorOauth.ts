import { useMutation, useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';

/** The vendors whose sign-in needs nothing but a click. */
export type SignInVendor = 'docusign' | 'outreach';

const path = (vendor: SignInVendor, orgId: string, step: 'status' | 'start') => `/organizations/${encodeURIComponent(orgId)}/connectors/${encodeURIComponent(vendor)}/oauth/${encodeURIComponent(step)}`;

/** Whether this deployment has an app at the vendor, without which there is no sign-in. */
export function useVendorOauthStatus(vendor: SignInVendor, orgId: string) {
  return useQuery({
    queryKey: ['connectors', 'oauth-status', vendor, orgId],
    queryFn: async () => (await client.get<{ configured: boolean }>(path(vendor, orgId, 'status'))).data,
    staleTime: 5 * 60 * 1000,
  });
}

export function useStartVendorOauth(vendor: SignInVendor, orgId: string) {
  return useMutation({
    onError: shownByCaller,
    mutationFn: async () => (await client.post<{ authorizeUrl: string }>(path(vendor, orgId, 'start'))).data,
  });
}
