import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { client } from '@/api/client';
import { messageFor } from '@/lib/httpError';
import { useAlertStore } from '@/stores/alertStore';
import { TEMPLATES_QUERY_KEY } from './useListTemplates';
import type { TemplateRowDTO } from './types';

export function useUnarchiveTemplate() {
  const qc = useQueryClient();
  const { t } = useTranslation(['admin', 'errors']);
  const push = useAlertStore((s) => s.push);
  return useMutation({
    mutationFn: async (templateId: string) => {
      const res = await client.post<TemplateRowDTO>(
        `/templates/${encodeURIComponent(templateId)}/unarchive`,
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: TEMPLATES_QUERY_KEY });
    },
    // Own onError so the global MutationCache.onError skips this hook (no double-toast).
    onError: (err) => {
      push({ variant: 'error', title: messageFor(err, t) });
    },
  });
}
