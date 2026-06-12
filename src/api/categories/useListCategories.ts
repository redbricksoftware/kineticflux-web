import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { CategoryRowDTO } from '@kineticflux/shared-dto/templates/category.entity';

export const CATEGORIES_QUERY_KEY = ['categories'] as const;

export function useListCategories() {
  return useQuery({
    queryKey: [...CATEGORIES_QUERY_KEY, 'list'],
    queryFn: async (): Promise<CategoryRowDTO[]> => {
      // NOTE (web-03-F3): svc GET /categories returns a bare array today (no
      // {items,nextCursor} envelope). If that route ever paginates, update
      // this to read res.data.items.
      const res = await client.get<CategoryRowDTO[]>('/categories');
      return res.data;
    },
  });
}
