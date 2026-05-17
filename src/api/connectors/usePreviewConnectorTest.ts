import { useMutation } from '@tanstack/react-query';
import type { PreviewConnectorTestDTO } from './index';
import { previewConnectorTest } from './index';

export function usePreviewConnectorTest(orgId: string) {
  return useMutation({
    mutationFn: (body: PreviewConnectorTestDTO) => previewConnectorTest(orgId, body),
  });
}
