import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { PlatformSearchListDTO } from '@kineticflux/shared-dto/platform/platformSearch.dto';

export function useGlobalSearch(q: string) {
  const query = q.trim();
  return useQuery<PlatformSearchListDTO>({
    queryKey: ['platform', 'search', query],
    enabled: query.length >= 2,
    queryFn: async () => {
      const r = await client.get<PlatformSearchListDTO>('/platform/search', {
        params: { q: query, limit: 20 },
      });
      return r.data;
    },
  });
}
