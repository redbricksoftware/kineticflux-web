import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import { TEMPLATES_QUERY_KEY } from './useListTemplates';
import type { TemplateDetailDTO } from './types';

export function useGetTemplate(templateId: string | undefined) {
  return useQuery({
    queryKey: [...TEMPLATES_QUERY_KEY, templateId],
    queryFn: async (): Promise<TemplateDetailDTO> => {
      const res = await client.get<TemplateDetailDTO>(`/templates/${encodeURIComponent(templateId!)}`);
      return res.data;
    },
    enabled: !!templateId,
  });
}
