import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { CategoryRowDTO } from '@kineticflux/shared-dto/dist/templates/category.entity';

export const CATEGORIES_QUERY_KEY = ['categories'] as const;

export function useListCategories() {
  return useQuery({
    queryKey: [...CATEGORIES_QUERY_KEY, 'list'],
    queryFn: async (): Promise<CategoryRowDTO[]> => {
      const res = await client.get<CategoryRowDTO[]>('/categories');
      return res.data;
    },
  });
}
