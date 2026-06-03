import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { COMPONENT_AI_METADATA_QUERY_KEY } from './useListComponentAIMetadata';
import type { ComponentAIMetadataRowDTO, UpsertPayload } from './types';

export function useUpsertComponentAIMetadata() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (vars: { componentId: string; body: UpsertPayload }) => {
      const res = await client.put<ComponentAIMetadataRowDTO>(
        `/admin/component-ai-metadata/${encodeURIComponent(vars.componentId)}`,
        vars.body,
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: COMPONENT_AI_METADATA_QUERY_KEY });
    },
  });
}
