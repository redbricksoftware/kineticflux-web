import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { ComponentAIMetadataRowDTO } from './types';

export const COMPONENT_AI_METADATA_QUERY_KEY = ['admin', 'component-ai-metadata'] as const;

export function useListComponentAIMetadata() {
  return useQuery({
    queryKey: COMPONENT_AI_METADATA_QUERY_KEY,
    queryFn: async (): Promise<ComponentAIMetadataRowDTO[]> => {
      const res = await client.get<ComponentAIMetadataRowDTO[]>('/admin/component-ai-metadata');
      return res.data;
    },
  });
}
