import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { TemplateRowDTO } from './types';

export const TEMPLATES_QUERY_KEY = ['templates'] as const;

export interface ListTemplatesParams {
  category?: string;
  scope?: 'PLATFORM' | 'ORG' | 'ALL';
  createdByMe?: boolean;
  includeArchived?: boolean;
}

export function useListTemplates(params?: ListTemplatesParams) {
  return useQuery({
    queryKey: [...TEMPLATES_QUERY_KEY, 'list', params ?? {}],
    queryFn: async (): Promise<TemplateRowDTO[]> => {
      const searchParams = new URLSearchParams();
      if (params?.category !== undefined) searchParams.set('category', params.category);
      if (params?.scope !== undefined) searchParams.set('scope', params.scope);
      if (params?.createdByMe !== undefined) searchParams.set('createdByMe', String(params.createdByMe));
      if (params?.includeArchived !== undefined) searchParams.set('includeArchived', String(params.includeArchived));
      const qs = searchParams.toString();
      const res = await client.get<TemplateRowDTO[]>(`/templates${qs ? `?${qs}` : ''}`);
      return res.data;
    },
  });
}
