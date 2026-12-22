import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import { TEMPLATES_QUERY_KEY } from './useListTemplates';
import type { HardDeleteConflictDTO } from './types';

export function useDeleteTemplate() {
  const qc = useQueryClient();
  return useMutation<void, AxiosError<HardDeleteConflictDTO>, string>({
    onError: shownByCaller,
    mutationFn: async (templateId: string) => {
      await client.delete(`/templates/${encodeURIComponent(templateId)}`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: TEMPLATES_QUERY_KEY });
    },
  });
}
