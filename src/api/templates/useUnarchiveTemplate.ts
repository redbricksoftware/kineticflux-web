import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { TEMPLATES_QUERY_KEY } from './useListTemplates';
import type { TemplateRowDTO } from './types';

export function useUnarchiveTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (templateId: string) => {
      const res = await client.post<TemplateRowDTO>(
        `/templates/${encodeURIComponent(templateId)}/unarchive`,
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: TEMPLATES_QUERY_KEY });
    },
  });
}
