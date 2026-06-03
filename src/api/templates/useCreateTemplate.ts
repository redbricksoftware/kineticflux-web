import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { client } from '@/api/client';
import { TEMPLATES_QUERY_KEY } from './useListTemplates';
import type { CreateTemplateDTO, TemplateRowDTO } from './types';

export function useCreateTemplate() {
  const qc = useQueryClient();
  return useMutation<TemplateRowDTO, AxiosError<unknown>, { orgId?: string; body: CreateTemplateDTO }>({
    mutationFn: async (vars) => {
      const url = vars.orgId
        ? `/organizations/${encodeURIComponent(vars.orgId)}/templates`
        : '/templates';
      const res = await client.post<TemplateRowDTO>(url, vars.body);
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: TEMPLATES_QUERY_KEY });
    },
  });
}
