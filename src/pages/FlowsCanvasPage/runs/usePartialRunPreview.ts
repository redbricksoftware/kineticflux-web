import { useMutation } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import type { PartialRunPreviewResponseDTO } from '@kineticflux/shared-dto/dist/runs/partialRunPreview.dto';
import { client } from '@/api/client';

export function usePartialRunPreview(args: { orgId: string; flowId: string }) {
  return useMutation<
    PartialRunPreviewResponseDTO,
    AxiosError<unknown>,
    { targetVertexId: string }
  >({
    mutationFn: async (input) => {
      const res = await client.post<PartialRunPreviewResponseDTO>(
        `/organizations/${args.orgId}/flows/${args.flowId}/runs/partial/preview`,
        { targetVertexId: input.targetVertexId },
      );
      return res.data;
    },
  });
}
