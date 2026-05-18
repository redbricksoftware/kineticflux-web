import { useMutation } from '@tanstack/react-query';
import { testCredentials } from '@/api/connectors';

export function useTestCredentials(orgId: string, vendor: string) {
  return useMutation({
    mutationFn: (fields: Record<string, string | number>) => testCredentials(orgId, vendor, fields),
  });
}
