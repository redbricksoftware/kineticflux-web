import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { client } from '@/api/client';
import { TEMPLATES_QUERY_KEY } from './useListTemplates';
import type { PatchTemplateDTO, TemplateRowDTO } from './types';

export function usePatchTemplate() {
  const qc = useQueryClient();
  return useMutation<TemplateRowDTO, AxiosError<unknown>, { templateId: string; body: PatchTemplateDTO }>({
    mutationFn: async (vars) => {
      const res = await client.patch<TemplateRowDTO>(
        `/templates/${encodeURIComponent(vars.templateId)}`,
        vars.body,
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: TEMPLATES_QUERY_KEY });
    },
  });
}
