import { useQuery } from '@tanstack/react-query';
import { fetchCredentialSchema, type CredentialSchemaDTO } from '@/api/connectors';

export function useCredentialSchema(vendor: string | null) {
  return useQuery<CredentialSchemaDTO>({
    queryKey: ['credential-schema', vendor],
    queryFn: () => fetchCredentialSchema(vendor as string),
    enabled: vendor !== null,
    staleTime: 5 * 60_000,
  });
}
