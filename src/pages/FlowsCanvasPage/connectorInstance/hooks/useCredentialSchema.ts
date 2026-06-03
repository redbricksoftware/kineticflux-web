import { useQuery } from '@tanstack/react-query';
import { fetchCredentialSchema, type CredentialSchemaDTO } from '@/api/connectors';

export function useCredentialSchema(vendor: string | null) {
  return useQuery<CredentialSchemaDTO>({
    queryKey: ['credential-schema', vendor],
    // The `enabled` guard ensures `vendor` is non-null when `queryFn` runs;
    // narrow here instead of casting to avoid the `as string` type suppression.
    queryFn: () => {
      if (!vendor) throw new Error('vendor is required');
      return fetchCredentialSchema(vendor);
    },
    enabled: vendor !== null,
    staleTime: 5 * 60_000,
  });
}
