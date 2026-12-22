import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import type { UpdateTemplateDTO } from '@kineticflux/shared-dto/templates/template.entity';

export function useUpdateTemplateMutation(templateId: string) {
  const qc = useQueryClient();
  return useMutation<{ lockVersion: number }, AxiosError<unknown>, UpdateTemplateDTO>({
    onError: shownByCaller,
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
