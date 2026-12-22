import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import { TEMPLATES_QUERY_KEY } from './useListTemplates';
import type { TemplateDetailDTO, UpdateTemplateDTO } from './types';

export function useUpdateTemplate() {
  const qc = useQueryClient();
  return useMutation<TemplateDetailDTO, AxiosError<unknown>, { templateId: string; body: UpdateTemplateDTO }>({
    onError: shownByCaller,
    mutationFn: async (vars) => {
      const res = await client.put<TemplateDetailDTO>(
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
