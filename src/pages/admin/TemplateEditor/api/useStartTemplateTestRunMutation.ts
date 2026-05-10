import { useMutation } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { client } from '@/api/client';
import type { TestRunRequestDTO, TestRunResponseDTO } from '@kineticflux/shared-dto/dist/templates/templateTestRun.dto';

export function useStartTemplateTestRunMutation(orgId: string) {
  return useMutation<TestRunResponseDTO, AxiosError<unknown>, TestRunRequestDTO>({
    mutationFn: async (body: TestRunRequestDTO): Promise<TestRunResponseDTO> => {
      const res = await client.post<TestRunResponseDTO>(
        `/organizations/${encodeURIComponent(orgId)}/flows/test-run`,
        body,
      );
      return res.data;
    },
  });
}
