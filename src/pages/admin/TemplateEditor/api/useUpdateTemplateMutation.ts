import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { client } from '@/api/client';
import type { UpdateTemplateDTO } from '@kineticflux/shared-dto/dist/templates/template.entity';

export function useUpdateTemplateMutation(templateId: string) {
  const qc = useQueryClient();
  return useMutation<{ lockVersion: number }, AxiosError<unknown>, UpdateTemplateDTO>({
    mutationFn: async (body: UpdateTemplateDTO): Promise<{ lockVersion: number }> => {
      const res = await client.put<{ lockVersion: number }>(
        `/templates/${encodeURIComponent(templateId)}`,
        body,
      );
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['templates', templateId] });
    },
  });
}
