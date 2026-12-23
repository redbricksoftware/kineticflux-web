import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import { TEMPLATES_QUERY_KEY } from './useListTemplates';
import type { TemplateDetailDTO } from './types';

export async function getTemplate(templateId: string): Promise<TemplateDetailDTO> {
  return (await client.get<TemplateDetailDTO>(`/templates/${encodeURIComponent(templateId)}`)).data;
}

export function useGetTemplate(templateId: string | undefined) {
  return useQuery({
    queryKey: [...TEMPLATES_QUERY_KEY, templateId],
    queryFn: async (): Promise<TemplateDetailDTO> => {
      if (!templateId) throw new Error('useGetTemplate: templateId is required');
      return getTemplate(templateId);
    },
    enabled: !!templateId,
  });
}
