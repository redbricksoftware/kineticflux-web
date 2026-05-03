import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { TEMPLATES_QUERY_KEY } from './useListTemplates';
import type { CreateTemplateDTO, TemplateRowDTO } from './types';

export function useCreateTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (vars: { orgId?: string; body: CreateTemplateDTO }) => {
      const url = vars.orgId
        ? `/organizations/${encodeURIComponent(vars.orgId)}/templates`
        : '/templates';
      const res = await client.post<TemplateRowDTO>(url, vars.body);
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: TEMPLATES_QUERY_KEY });
    },
  });
}
