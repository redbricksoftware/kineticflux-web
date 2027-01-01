import { SecretKindENUM } from '@kineticflux/shared-dto/enums/index';
import type { SecretRefSummary } from '@/api/secret-refs';

export type PlatformSecretPurpose =
  | 'billingAlert'
  | 'billingWebhook'
  | 'billing'
  | 'webhookSigning'
  | 'webhookPolling'
  | 'connector'
  | 'assistOrg'
  | 'assistUser'
  | 'oauth'
  | 'platform';

export interface SecretOrigin {
  managedByPlatform: boolean;
  purpose: PlatformSecretPurpose | null;
}

const WEBHOOK_SIGNING_RE = /^webhook-signing-[0-9a-f-]{36}/i;
const WEBHOOK_POLLING_RE = /^webhook-polling-[0-9a-f-]{36}/i;

/**
 * Classifies whether a secret was created by the platform and what it is used
 * for, using only the metadata fields returned by `GET /organizations/:orgId/secret-refs`.
 */
export function classifySecretOrigin(
  secret: Pick<SecretRefSummary, 'name' | 'kind' | 'bindable'>,
): SecretOrigin {
  const { name, kind, bindable } = secret;
  if (name.startsWith('token-svc/alert-webhook-secret/')) {
    return { managedByPlatform: true, purpose: 'billingAlert' };
  }
  if (name.startsWith('token-svc/billing-webhook-secret/')) {
    return { managedByPlatform: true, purpose: 'billingWebhook' };
  }
  if (name.startsWith('token-svc/')) {
    return { managedByPlatform: true, purpose: 'billing' };
  }
  if (name.startsWith('connector-instance:')) {
    return { managedByPlatform: true, purpose: 'connector' };
  }
  if (name.startsWith('__assist_org_key__')) {
    return { managedByPlatform: true, purpose: 'assistOrg' };
  }
  if (name.startsWith('__assist_user_key__')) {
    return { managedByPlatform: true, purpose: 'assistUser' };
  }
  if (WEBHOOK_SIGNING_RE.test(name)) {
    return { managedByPlatform: true, purpose: 'webhookSigning' };
  }
  if (WEBHOOK_POLLING_RE.test(name)) {
    return { managedByPlatform: true, purpose: 'webhookPolling' };
  }
  if (bindable === false && kind === SecretKindENUM.OAUTH_TOKEN) {
    return { managedByPlatform: true, purpose: 'oauth' };
  }
  if (bindable === false) {
    return { managedByPlatform: true, purpose: 'platform' };
  }
  return { managedByPlatform: false, purpose: null };
}
