import { useQuery } from '@tanstack/react-query';
import { listCatalog } from './index';

export const catalogQueryKey = () => ['connectors', 'catalog'] as const;

export function useCatalog() {
  return useQuery({
    queryKey: catalogQueryKey(),
    queryFn: listCatalog,
    staleTime: 5 * 60 * 1000, // catalog changes infrequently
  });
}
