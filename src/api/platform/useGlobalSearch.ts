import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { PlatformSearchListDTO } from '@kineticflux/shared-dto/dist/platform/platformSearch.dto';

export function useGlobalSearch(q: string) {
  return useQuery<PlatformSearchListDTO>({
    queryKey: ['platform', 'search', q],
    enabled: q.length >= 2,
    queryFn: async () => {
      const r = await client.get<PlatformSearchListDTO>('/platform/search', {
        params: { q, limit: 20 },
      });
      return r.data;
    },
  });
}
