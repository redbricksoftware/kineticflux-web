import { describe, it, expect } from 'vitest';
import { SecretKindENUM } from '@kineticflux/shared-dto/enums/index';
import { classifySecretOrigin } from './secretOrigin';

const UUID = '01a2cd18-02e4-7fca-827f-74928dd4d48f';

describe('classifySecretOrigin', () => {
  it.each([
    [`token-svc/alert-webhook-secret/${UUID}`, SecretKindENUM.WEBHOOK_SECRET, false, 'billingAlert'],
    [`token-svc/billing-webhook-secret/${UUID}`, SecretKindENUM.WEBHOOK_SECRET, false, 'billingWebhook'],
    [`token-svc/other-secret/${UUID}`, SecretKindENUM.WEBHOOK_SECRET, false, 'billing'],
    ['connector-instance:Stripe', SecretKindENUM.GENERIC, false, 'connector'],
    [`__assist_org_key__${UUID}`, SecretKindENUM.API_KEY, false, 'assistOrg'],
    [`__assist_user_key__${UUID}`, SecretKindENUM.API_KEY, false, 'assistUser'],
    [`webhook-signing-${UUID}-${UUID}-1234`, SecretKindENUM.WEBHOOK_SECRET, true, 'webhookSigning'],
    [`webhook-polling-${UUID}-${UUID}-1234`, SecretKindENUM.POLLING_SECRET, true, 'webhookPolling'],
    ['Zendesk OAuth — acme', SecretKindENUM.OAUTH_TOKEN, false, 'oauth'],
    ['internal-managed', SecretKindENUM.GENERIC, false, 'platform'],
  ] as const)('classifies %s as %s', (name, kind, bindable, purpose) => {
    expect(classifySecretOrigin({ name, kind, bindable })).toEqual({
      managedByPlatform: true,
      purpose,
    });
  });

  it('treats user-created secrets as non-platform', () => {
    expect(classifySecretOrigin({ name: 'STRIPE_API_KEY', kind: SecretKindENUM.API_KEY, bindable: true })).toEqual({
      managedByPlatform: false,
      purpose: null,
    });
    expect(classifySecretOrigin({ name: 'my-webhook-secret', kind: SecretKindENUM.WEBHOOK_SECRET, bindable: undefined })).toEqual({
      managedByPlatform: false,
      purpose: null,
    });
  });
});
