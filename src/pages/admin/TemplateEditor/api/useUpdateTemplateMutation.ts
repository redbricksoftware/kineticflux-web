import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import type { UpdateTemplateDTO } from '@kineticflux/shared-dto/templates/template.entity';
import type { EditedTemplate } from './useTemplateDetailQuery';

/** svc answers with the template as it is stored now, without the values that it blanked. */
export function useUpdateTemplateMutation(templateId: string) {
  const qc = useQueryClient();
  return useMutation<EditedTemplate, AxiosError<unknown>, UpdateTemplateDTO>({
    onError: shownByCaller,
    mutationFn: async (body: UpdateTemplateDTO): Promise<EditedTemplate> => {
      const res = await client.put<EditedTemplate>(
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
