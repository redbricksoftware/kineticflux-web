import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { client } from '@/api/client';
import { CATEGORIES_QUERY_KEY } from './useListCategories';
import type { CategoryRowDTO, CreateCategoryDTO } from '@kineticflux/shared-dto/dist/templates/category.entity';

export function useCreateCategory() {
  const qc = useQueryClient();
  return useMutation<CategoryRowDTO, AxiosError<unknown>, CreateCategoryDTO>({
    mutationFn: async (body) => {
      const res = await client.post<CategoryRowDTO>('/categories', body);
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: CATEGORIES_QUERY_KEY });
    },
  });
}
