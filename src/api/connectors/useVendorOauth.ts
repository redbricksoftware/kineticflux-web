import { useMutation, useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';

/**
 * The vendors with the common sign-in button, with their names. Slack, Google and Zendesk have buttons of
 * their own. Some need an entry first: SIGN_IN_ENTRIES.
 */
export const SIGN_IN_VENDORS = {
  adroll: 'AdRoll',
  airtable: 'Airtable',
  docusign: 'DocuSign',
  dynamics365: 'Dynamics 365',
  gusto: 'Gusto',
  intercom: 'Intercom',
  jira: 'Jira',
  linear: 'Linear',
  linkedin: 'LinkedIn',
  m365: 'Microsoft 365',
  monday: 'Monday.com',
  notion: 'Notion',
  outreach: 'Outreach',
  pinterest: 'Pinterest',
  'power-bi': 'Power BI',
  quickbooks: 'QuickBooks',
  ringcentral: 'RingCentral',
  shopify: 'Shopify',
  square: 'Square',
  xero: 'Xero',
  zoom: 'Zoom',
} as const;
export type SignInVendor = keyof typeof SIGN_IN_VENDORS;
export const isSignInVendor = (vendor: string): vendor is SignInVendor => Object.hasOwn(SIGN_IN_VENDORS, vendor);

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
    mutationFn: async (entry?: Record<string, string>) => (await client.post<{ authorizeUrl: string }>(path(vendor, orgId, 'start'), entry)).data,
  });
}
