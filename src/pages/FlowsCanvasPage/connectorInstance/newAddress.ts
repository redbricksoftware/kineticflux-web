import type { CredentialFieldDTO } from '@kineticflux/shared-dto/connectors/credential-schema.dto';
import { isSecretFieldType } from '@kineticflux/shared-dto/connectors/credential-classification.util';

/**
 * A stored secret goes only to the address it was entered for (D70). svc decides that, and
 * refuses with SECRET_REENTRY_REQUIRED. What stands here is only to say it while somebody types.
 *
 * The fields that are no address: a copy of NOT_AN_ADDRESS in svc's
 * src/connectors/utils/newAddress.util.ts. One that is missing here costs a needless hint.
 */
const NOT_AN_ADDRESS: ReadonlySet<string> = new Set([
  ...['accessKeyId', 'accountSid', 'apiId', 'apiKey', 'appId', 'appKey', 'bindDN', 'clientId', 'companyId', 'consumerKey', 'email', 'headerName', 'installationId', 'personalAccessTokenName', 'publicKey', 'role', 'tenantId', 'userId', 'username'],
  ...['apiVersion', 'authMode', 'authType', 'encrypt', 'forcePathStyle', 'grantedScopes', 'hostKeyFingerprint', 'saslMechanism', 'secure', 'ssl'],
  ...['accountId', 'boxSubjectId', 'boxSubjectType', 'bucket', 'companyUuid', 'database', 'db', 'extensionId', 'httpPath', 'locationId', 'merchantId', 'orgId', 'organization', 'organizationId', 'personId', 'phoneNumberId'],
  ...['projectId', 'realmId', 'schema', 'siteContentUrl', 'spaceId', 'storeHash', 'vhost', 'wabaId', 'warehouse'],
  'oauthAccountId',
]);

const isAddressField = (field: CredentialFieldDTO): boolean => !isSecretFieldType(field.type) && (field.type === 'url' || !NOT_AN_ADDRESS.has(field.key));

/** Roughly svc's: it knows more ways to write the same address, and then does not refuse. */
const spelling = (value: string | number | undefined): string => String(value ?? '').trim().toLowerCase().replace(/\/+$/, '');

export function changedAddressFields(fields: readonly CredentialFieldDTO[], stored: Readonly<Record<string, string | number>>, values: Readonly<Record<string, string>>): string[] {
  return fields.filter((f) => isAddressField(f) && spelling(stored[f.key]) !== spelling(values[f.key])).map((f) => f.key);
}

export interface ReentryRefusal {
  changedFields: string[];
  /** The secrets to send together with the address. An optional one sent as '' is removed. */
  requiredFields: string[];
  /** A sign-in made the secrets, so nobody can enter them. */
  reconnect: boolean;
}

export function reentryRefusalOf(error: unknown): ReentryRefusal | null {
  const data = (error as { response?: { data?: { code?: unknown } & Partial<ReentryRefusal> } } | null)?.response?.data;
  if (data?.code !== 'SECRET_REENTRY_REQUIRED') return null;
  return { changedFields: data.changedFields ?? [], requiredFields: data.requiredFields ?? [], reconnect: data.reconnect === true };
}
