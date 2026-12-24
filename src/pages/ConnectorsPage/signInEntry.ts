import type { SignInVendor } from '@/api/connectors/useVendorOauth';

/** What svc has to be told before a sign-in: which account or server of the vendor it is for. */
export interface SignInEntry {
  /** Its name in the request, in the form of the vendor and on the metadata of the connection. */
  key: string;
  /** Nothing but these. Without it: a text that `read` takes. */
  choices?: readonly string[];
  /** As svc wants it, or undefined for what svc would refuse. */
  read: (text: string) => string | undefined;
}

const matching = (pattern: RegExp, text: string) => (pattern.test(text) ? text : undefined);
const ENVIRONMENTS = ['production', 'sandbox'];

/** The rules are those of svc: dataverseUrl.util.ts, shopifyOauthController.start.dto.ts, ringcentralOauthController.start.dto.ts. */
export const SIGN_IN_ENTRIES: Partial<Record<SignInVendor, SignInEntry>> = {
  dynamics365: {
    key: 'dataverseUrl',
    // A name of the DNS, so without `_`, without a hyphen at its ends and of 63 characters at most.
    read: (text) => matching(/^https:\/\/[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.api)?\.crm\d*\.dynamics\.com$/i, text.trim().replace(/\/+$/, '').replace(/\/api\/data\/v[0-9.]+$/, '')),
  },
  ringcentral: { key: 'environment', choices: ENVIRONMENTS, read: (text) => (ENVIRONMENTS.includes(text) ? text : undefined) },
  shopify: {
    key: 'shop',
    read: (text) => matching(/^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]\.myshopify\.com$/, text.trim().toLowerCase().replace(/^https:\/\//, '').replace(/\/+$/, '')),
  },
};
