import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { COMPONENT_AI_METADATA_QUERY_KEY } from './useListComponentAIMetadata';

export function useDeleteComponentAIMetadata() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (componentId: string) => {
      await client.delete(`/admin/component-ai-metadata/${encodeURIComponent(componentId)}`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: COMPONENT_AI_METADATA_QUERY_KEY });
    },
  });
}
