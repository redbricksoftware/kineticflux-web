import { useMutation } from '@tanstack/react-query';
import { shownByCaller } from '@/api/shownByCaller';
import { testCredentials, testCredentialsForInstance } from '@/api/connectors';

/**
 * Mutation hook for credential testing.
 *
 * Create mode (no instanceId): posts the full credential payload to the
 * vendor-level credential-test endpoint. Shape is validated as-is.
 *
 * Edit mode (instanceId supplied): posts to the instance-scoped endpoint
 * (bug #21 fix). Svc loads the stored vault, merges the supplied `fields`
 * patch on top, then validates + runs the test adapter. The user does not
 * need to re-type any stored secret — blank fields in the patch mean
 * "keep the stored value".
 */
export function useTestCredentials(orgId: string, vendor: string, instanceId?: string) {
  return useMutation({
    onError: shownByCaller,
    mutationFn: (fields: Record<string, string | number>) =>
      instanceId
        ? testCredentialsForInstance(orgId, vendor, instanceId, fields)
        : testCredentials(orgId, vendor, fields),
  });
}
