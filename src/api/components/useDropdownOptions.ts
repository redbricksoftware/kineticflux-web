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

/**
 * Serialize a value to JSON with object keys sorted recursively so that
 * `{b:2,a:1}` and `{a:1,b:2}` produce identical strings (cache-key stable).
 */
export function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_key, val: unknown) => {
    if (val !== null && typeof val === 'object' && !Array.isArray(val)) {
      return Object.fromEntries(
        Object.entries(val as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)),
      );
    }
    return val;
  });
}

export function useDropdownOptions(params: Params): UseQueryResult<DropdownOptionsResponse, Error> {
  const { orgId, componentName, inputName, inputs, enabled } = params;
  return useQuery({
    queryKey: ['dropdown-options', orgId, componentName, inputName, stableStringify(inputs)],
    queryFn: async () => {
      const res = await client.post<DropdownOptionsResponse>(
        `/organizations/${encodeURIComponent(orgId)}/components/${encodeURIComponent(componentName)}/inputs/${encodeURIComponent(inputName)}/options`,
        { inputs },
        { isRead: true },
      );
      return res.data;
    },
    enabled,
    staleTime: 60_000,
  });
}
