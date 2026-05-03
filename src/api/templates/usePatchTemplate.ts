import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { TEMPLATES_QUERY_KEY } from './useListTemplates';
import type { PatchTemplateDTO, TemplateRowDTO } from './types';

export function usePatchTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (vars: { templateId: string; body: PatchTemplateDTO }) => {
      const res = await client.patch<TemplateRowDTO>(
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
