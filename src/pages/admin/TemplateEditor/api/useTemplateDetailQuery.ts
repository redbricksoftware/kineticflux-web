import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { TemplateDetailDTO } from '@kineticflux/shared-dto/templates/template.entity';

export type EditedTemplate = TemplateDetailDTO & { lockVersion: number };

export function useTemplateDetailQuery(templateId: string) {
  return useQuery({
    queryKey: ['templates', templateId, 'detail'],
    queryFn: async (): Promise<EditedTemplate> => {
      const res = await client.get<EditedTemplate>(
        `/templates/${encodeURIComponent(templateId)}`,
      );
      return res.data;
    },
    enabled: Boolean(templateId),
  });
}
