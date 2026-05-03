import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { CATEGORIES_QUERY_KEY } from './useListCategories';
import type { CategoryRowDTO, UpdateCategoryDTO } from '@integrationbuilder/shared-dto';

export function useUpdateCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (vars: { categoryId: string; body: UpdateCategoryDTO }) => {
      const res = await client.patch<CategoryRowDTO>(
        `/categories/${encodeURIComponent(vars.categoryId)}`,
        vars.body,
      );
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: CATEGORIES_QUERY_KEY });
    },
  });
}
