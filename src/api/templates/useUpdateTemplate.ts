import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { TEMPLATES_QUERY_KEY } from './useListTemplates';
import type { TemplateDetailDTO, UpdateTemplateDTO } from './types';

export function useUpdateTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (vars: { templateId: string; body: UpdateTemplateDTO }) => {
      const res = await client.put<TemplateDetailDTO>(
        `/templates/${encodeURIComponent(vars.templateId)}`,
        vars.body,
      );
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: TEMPLATES_QUERY_KEY });
    },
  });
}
