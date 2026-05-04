import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { client } from '@/api/client';
import { CATEGORIES_QUERY_KEY } from './useListCategories';
import type { CategoryRowDTO, UpdateCategoryDTO } from '@kineticflux/shared-dto/dist/templates/category.entity';

export function useUpdateCategory() {
  const qc = useQueryClient();
  return useMutation<CategoryRowDTO, AxiosError<unknown>, { categoryId: string; body: UpdateCategoryDTO }>({
    mutationFn: async (vars) => {
      const res = await client.patch<CategoryRowDTO>(
        `/categories/${encodeURIComponent(vars.categoryId)}`,
        vars.body,
      );
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: CATEGORIES_QUERY_KEY });
      qc.invalidateQueries({ queryKey: ['templates'] });
    },
  });
}
