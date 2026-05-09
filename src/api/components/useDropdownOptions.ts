import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { client } from '@/api/client';

interface Option {
  value: string;
  label?: string;
}

interface Params {
  orgId: string;
  componentName: string;
  inputName: string;
  inputs: Record<string, unknown>;
  enabled: boolean;
}

export interface DropdownOptionsResponse {
  options: Option[];
}

export function useDropdownOptions(params: Params): UseQueryResult<DropdownOptionsResponse, Error> {
  const { orgId, componentName, inputName, inputs, enabled } = params;
  return useQuery({
    queryKey: ['dropdown-options', orgId, componentName, inputName, JSON.stringify(inputs)],
    queryFn: async () => {
      const res = await client.post<DropdownOptionsResponse>(
        `/organizations/${orgId}/components/${componentName}/inputs/${inputName}/options`,
        { inputs },
      );
      return res.data;
    },
    enabled,
    staleTime: 60_000,
  });
}
