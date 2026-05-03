import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { CATEGORIES_QUERY_KEY } from './useListCategories';

export function useDeleteCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (categoryId: string) => {
      await client.delete(`/categories/${encodeURIComponent(categoryId)}`);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: CATEGORIES_QUERY_KEY });
      qc.invalidateQueries({ queryKey: ['templates'] });
    },
  });
}
