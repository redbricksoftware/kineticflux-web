import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { CATEGORIES_QUERY_KEY } from './useListCategories';
import type { CategoryRowDTO, CreateCategoryDTO } from '@integrationbuilder/shared-dto';

export function useCreateCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: CreateCategoryDTO) => {
      const res = await client.post<CategoryRowDTO>('/categories', body);
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: CATEGORIES_QUERY_KEY });
    },
  });
}
