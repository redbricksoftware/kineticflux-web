import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { TemplateDetailDTO } from '@kineticflux/shared-dto/dist/templates/template.entity';

export function useTemplateDetailQuery(templateId: string) {
  return useQuery({
    queryKey: ['templates', templateId, 'detail'],
    queryFn: async (): Promise<TemplateDetailDTO & { lockVersion: number }> => {
      const res = await client.get<TemplateDetailDTO & { lockVersion: number }>(
        `/templates/${encodeURIComponent(templateId)}`,
      );
      return res.data;
    },
    enabled: Boolean(templateId),
  });
}
