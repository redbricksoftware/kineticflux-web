import { useMutation } from '@tanstack/react-query';

const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export interface RunPartialResponse {
  flowRunId: string;
  kind: string;
}

export function useRunPartial(args: { orgId: string; flowId: string }) {
  return useMutation({
    mutationFn: async (input: { targetVertexId: string; reuseStrategy?: 'REUSE' | 'RERUN_ALL' }): Promise<RunPartialResponse> => {
      const res = await fetch(
        `${apiBase}/organizations/${args.orgId}/flows/${args.flowId}/runs/partial`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            targetVertexId: input.targetVertexId,
            ...(input.reuseStrategy ? { reuseStrategy: input.reuseStrategy } : {}),
          }),
          credentials: 'include',
        },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as { code?: string };
        throw new Error(`Partial run failed: ${res.status} ${body?.code ?? ''}`.trim());
      }
      return res.json() as Promise<RunPartialResponse>;
    },
  });
}
