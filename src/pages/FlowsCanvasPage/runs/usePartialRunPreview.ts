import { useMutation } from '@tanstack/react-query';
import type { PartialRunPreviewResponseDTO } from '@kineticflux/shared-dto/dist/runs/partialRunPreview.dto';

const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export function usePartialRunPreview(args: { orgId: string; flowId: string }) {
  return useMutation({
    mutationFn: async (input: { targetVertexId: string }): Promise<PartialRunPreviewResponseDTO> => {
      const res = await fetch(
        `${apiBase}/organizations/${args.orgId}/flows/${args.flowId}/runs/partial/preview`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ targetVertexId: input.targetVertexId }),
          credentials: 'include',
        },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as { code?: string };
        throw new Error(`Preview failed: ${res.status} ${body?.code ?? ''}`.trim());
      }
      return res.json() as Promise<PartialRunPreviewResponseDTO>;
    },
  });
}
